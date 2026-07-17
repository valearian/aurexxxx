import { getUser } from "@netlify/identity";
import { db } from "../../db/index.js";
import { userCredits, registeredIps } from "../../db/schema.js";
import { eq, and } from "drizzle-orm";

export default async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname;

  // 1. Authenticate user
  const user = await getUser();
  if (!user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Enforce verified email requirement
  if (!user.emailVerified) {
    return new Response(
      JSON.stringify({ error: "Email not verified. Пожалуйста, подтвердите вашу почту перед использованием сайта." }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );
  }

  // Get client IP address
  const clientIp = req.headers.get("x-nf-client-connection-ip") || req.headers.get("client-ip") || "127.0.0.1";

  if (path.endsWith("/api/user-state")) {
    try {
      // Find existing credits
      let [record] = await db
        .select()
        .from(userCredits)
        .where(eq(userCredits.userId, user.id));

      if (!record) {
        // Multi-account prevention: Check if this IP is already registered to a different user
        const [ipRecord] = await db
          .select()
          .from(registeredIps)
          .where(eq(registeredIps.ip, clientIp));

        if (ipRecord && ipRecord.userId !== user.id) {
          return new Response(
            JSON.stringify({
              error: "Регистрация нескольких аккаунтов с одного IP запрещена.",
              multiAccountBypass: true,
            }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }

        // Register IP
        await db.insert(registeredIps).values({
          ip: clientIp,
          userId: user.id,
        });

        // Create new user record with 100 credits
        [record] = await db
          .insert(userCredits)
          .values({
            userId: user.id,
            email: user.email || "",
            credits: 100,
            signupIp: clientIp,
          })
          .returning();
      }

      // Check daily credit grant: 10 credits every 24 hours
      const now = new Date();
      const lastClaim = record.lastDailyClaim ? new Date(record.lastDailyClaim) : new Date(0);
      const diffMs = now.getTime() - lastClaim.getTime();
      const diffHours = diffMs / (1000 * 60 * 60);

      let claimedToday = false;
      if (diffHours >= 24) {
        record.credits += 10;
        await db
          .update(userCredits)
          .set({
            credits: record.credits,
            lastDailyClaim: now,
          })
          .where(eq(userCredits.userId, user.id));
        claimedToday = true;
      }

      return new Response(
        JSON.stringify({
          credits: record.credits,
          claimedToday,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (e: any) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  if (path.endsWith("/api/execute-query")) {
    if (req.method !== "POST") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { "Content-Type": "application/json" },
      });
    }

    try {
      const { query } = await req.json();

      // WAF rules list matching user-requested vulnerabilities
      const wafRules = [
        {
          id: "path_traversal_lfi",
          name: "Path Traversal & LFI (Local File Inclusion)",
          pattern: /(\.\.\/|\.\.\\|etc\/passwd|etc\/hosts|boot\.ini|win\.ini|file:\/\/)/i,
          description: "Блокировка попыток выхода за пределы корневой директории веб-сервера или чтения локальных файлов конфигурации."
        },
        {
          id: "rfi",
          name: "RFI (Remote File Inclusion)",
          pattern: /(http:\/\/|https:\/\/|ftp:\/\/)(?![a-zA-Z0-9-]+\.example-demo\.test)/i,
          description: "Предотвращение загрузки и выполнения стороннего кода со сторонних серверов."
        },
        {
          id: "os_command_injection_rce",
          name: "OS Command Injection & RCE",
          pattern: /(;\s*(cat|ls|pwd|whoami|id|sh|bash|ping|uname)|\|\s*(cat|ls|pwd|whoami|id|sh|bash|ping|uname)|&&\s*(cat|ls|pwd|whoami|id|sh|bash|ping|uname)|\$\(.*\)|\`.*\`)/i,
          description: "Предотвращение выполнения системных команд и удаленного кода (Remote Code Execution) через инъекции."
        },
        {
          id: "xxe",
          name: "XXE (XML External Entity)",
          pattern: /(<!ENTITY|SYSTEM|PUBLIC|<!DOCTYPE)/i,
          description: "Защита парсера XML от инъекций внешних сущностей, ведущих к раскрытию системных данных."
        },
        {
          id: "ssti",
          name: "SSTI (Server-Side Template Injection)",
          pattern: /(\{\{.*?\}\}|\$\{.*?\}|\<%.*?%\>)/i,
          description: "Блокировка вредоносного внедрения шаблонов в рендереры (Jinja, Twig, Freemarker, Thymeleaf)."
        },
        {
          id: "idor",
          name: "IDOR (Insecure Direct Object Reference)",
          pattern: /(\/users\/[0-9]+|\/profile\?id=|\/api\/accounts\/|user_id=)/i,
          description: "Контроль несанкционированного прямого доступа к объектам и чужим учетным записям."
        },
        {
          id: "code_injection",
          name: "Code Injection",
          pattern: /(eval\(|exec\(|system\(|passthru\(|shell_exec\(|popen\()/i,
          description: "Обнаружение и фильтрация попыток выполнения произвольного программного кода в интерпретаторах (PHP, Python, JS)."
        },
        {
          id: "ldap_injection",
          name: "LDAP Injection",
          pattern: /(\*\(objectClass=\*\)|\(mail=\*\)|&|\!)/,
          // Only trigger if looks like a typical LDAP filter
          filter: (q: string) => q.includes("(") && q.includes(")") && (q.includes("*") || q.includes("&") || q.includes("|")),
          description: "Защита каталогов LDAP от модификации поисковых запросов и обхода аутентификации."
        },
        {
          id: "security_misconfiguration",
          name: "Security Misconfiguration",
          pattern: /(debug=true|env=|show_errors=1|\.git|\.env)/i,
          description: "Защита от попыток эксплуатации ошибочных настроек безопасности, раскрытия переменных окружения или логов."
        },
        {
          id: "clickjacking",
          name: "Clickjacking Protection",
          pattern: /(<iframe|iframe\s+src=|X-Frame-Options)/i,
          description: "Блокировка попыток встраивания интерфейса сайта во фреймы сторонних ресурсов для кражи кликов."
        },
        {
          id: "open_redirect",
          name: "Open Redirect",
          pattern: /(\?redirect=|\?url=|\?next=)(https?:\/\/)/i,
          description: "Защита пользователей от перенаправления на фишинговые и вредоносные сторонние ресурсы."
        },
        {
          id: "file_upload_bypass",
          name: "File Upload Bypass",
          pattern: /(\.php|\.phtml|\.exe|\.sh|\.asp|\.jsp|multipart\/form-data)/i,
          description: "Предотвращение обхода ограничений загрузки исполняемых и потенциально опасных расширений файлов."
        },
        {
          id: "nosql_injection",
          name: "NoSQL Injection",
          pattern: /(\$gt|\$ne|\$eq|\$where|db\..*?find)/i,
          description: "Нейтрализация попыток внедрения специальных операторов в нереляционные СУБД (MongoDB и др.)."
        },
        {
          id: "xpath_injection",
          name: "XPath Injection",
          pattern: /('\s*or\s*1\s*=\s*1|"\s*or\s*1\s*=\s*1|string\(\)|concat\(\)|count\(\))/i,
          description: "Предотвращение деструктивных запросов к XML-базам данных путем модификации логики XPath."
        },
        {
          id: "cache_poisoning",
          name: "Cache Poisoning",
          pattern: /(X-Forwarded-Host|X-Host|X-Original-URL|X-Rewrite-URL)/i,
          description: "Предотвращение отравления кэша HTTP-сервера вредоносными заголовками."
        },
        {
          id: "csp_bypass",
          name: "CSP Bypass",
          pattern: /(unsafe-inline|script-src|<script.*?src=)/i,
          description: "Ограничение уязвимостей Content Security Policy для защиты от внедрения сторонних скриптов."
        }
      ];

      // Perform checking
      for (const rule of wafRules) {
        let isMatch = rule.pattern.test(query);
        if (isMatch && rule.filter) {
          isMatch = rule.filter(query);
        }

        if (isMatch) {
          return new Response(
            JSON.stringify({
              wafBlocked: true,
              ruleId: rule.id,
              ruleName: rule.name,
              description: rule.description,
              payload: query
            }),
            {
              status: 403,
              headers: { "Content-Type": "application/json" }
            }
          );
        }
      }

      // Retrieve user balance
      const [record] = await db
        .select()
        .from(userCredits)
        .where(eq(userCredits.userId, user.id));

      if (!record || record.credits < 10) {
        return new Response(
          JSON.stringify({ error: "Недостаточно кредитов. Требуется минимум 10 кредитов." }),
          { status: 402, headers: { "Content-Type": "application/json" } }
        );
      }

      // Deduct 10 credits
      const newCredits = record.credits - 10;
      await db
        .update(userCredits)
        .set({ credits: newCredits })
        .where(eq(userCredits.userId, user.id));

      return new Response(
        JSON.stringify({
          success: true,
          newCredits,
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    } catch (e: any) {
      return new Response(JSON.stringify({ error: e.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  return new Response("Not found", { status: 404 });
};

export const config = {
  path: ["/api/user-state", "/api/execute-query"],
};
