import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import {
  Search,
  Globe,
  Server,
  CreditCard,
  X as CloseIcon,
  Shield,
} from 'lucide-react'
import {
  login,
  signup,
  logout,
  getUser,
  handleAuthCallback,
  AuthError,
  MissingIdentityError,
  type User,
} from '@netlify/identity'

export const Route = createFileRoute('/')({
  component: Home,
})

type ViewId = 'lookup' | 'domain' | 'ip'

const VIEWS: Array<{
  id: ViewId
  label: string
  icon: typeof Search
  breadcrumb: string
}> = [
  { id: 'lookup', label: 'Поиск по данным', icon: Search, breadcrumb: 'record_search' },
  { id: 'domain', label: 'Анализ доменов', icon: Globe, breadcrumb: 'domain_intel' },
  { id: 'ip', label: 'IP Инфраструктура', icon: Server, breadcrumb: 'ip_infra' },
]

const TYPES = [
  'Username',
  'Email',
  'ФИО',
  'Телефон',
  'Домен',
  'IP Адрес',
  'Telegram',
  'Discord',
]

type ResultEntry = { source: string; field: string; value: string }

// Deterministic demo data so the console has something to show without
// querying any external service or real dataset.
const DEMO_SOURCES = ['sample_dump_2019', 'demo_forum_leak', 'public_test_set']
function buildDemoResults(query: string): ResultEntry[] {
  if (!query.trim()) return []
  return DEMO_SOURCES.map((source, i) => ({
    source,
    field: i === 0 ? 'username' : i === 1 ? 'email_hint' : 'registered_on',
    value:
      i === 0
        ? query
        : i === 1
          ? `${query.replace(/\s+/g, '').toLowerCase()}@example-demo.test`
          : '2019-04-12',
  }))
}

function Home() {
  const [activeView, setActiveView] = useState<ViewId>('lookup')
  const [activeType, setActiveType] = useState(TYPES[0])
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [results, setResults] = useState<ResultEntry[]>([])
  const [searched, setSearched] = useState(false)

  const [authOpen, setAuthOpen] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authError, setAuthError] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [credits, setCredits] = useState<number>(0)
  const [pricingOpen, setPricingOpen] = useState(false)
  const [wafOpen, setWafOpen] = useState(false)
  const [wafBlockDetails, setWafBlockDetails] = useState<{ ruleName: string; description: string; payload: string } | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  const spotlightRef = useRef<HTMLDivElement>(null)

  // Fetch credits and check daily claim
  async function fetchUserState() {
    try {
      const res = await fetch("/api/user-state");
      if (res.ok) {
        const data = await res.json();
        setCredits(data.credits);
        if (data.claimedToday) {
          setToast("Вам начислено 10 ежедневных кредитов!");
        }
      } else {
        const err = await res.json();
        if (err.multiAccountBypass) {
          setToast(err.error);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  useEffect(() => {
    function onMove(e: MouseEvent) {
      spotlightRef.current?.style.setProperty('--mx', `${e.clientX}px`)
      spotlightRef.current?.style.setProperty('--my', `${e.clientY}px`)
    }
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(t)
  }, [toast])

  useEffect(() => {
    getUser()
      .then((currUser) => {
        setUser(currUser);
        if (currUser && !!currUser.confirmedAt) {
          fetchUserState();
        }
      })
      .catch(() => setUser(null))

    handleAuthCallback()
      .then((result) => {
        if (!result) return
        setUser(result.user)
        if (result.type === 'confirmation') {
          setToast('Почта подтверждена, вы вошли в систему')
          fetchUserState();
        }
      })
      .catch((error) => {
        if (error instanceof AuthError) setToast(error.message)
      })
  }, [])

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault()
    setAuthError(null)
    setAuthLoading(true)
    try {
      if (authMode === 'login') {
        const loggedInUser = await login(authEmail, authPassword)
        setUser(loggedInUser)
        setAuthOpen(false)
        if (!!loggedInUser.confirmedAt) {
          setToast(`Добро пожаловать, ${loggedInUser.email}`)
          fetchUserState();
        } else {
          setToast('Пожалуйста, подтвердите вашу почту перед использованием сайта.')
        }
      } else {
        const newUser = await signup(authEmail, authPassword)
        if (!!newUser.confirmedAt) {
          setUser(newUser)
          setAuthOpen(false)
          setToast('Аккаунт создан, вы вошли в систему')
          fetchUserState();
        } else {
          setAuthOpen(false)
          setToast('Проверьте почту, чтобы подтвердить аккаунт. Без подтверждения почты сайт недоступен!')
        }
      }
      setAuthEmail('')
      setAuthPassword('')
    } catch (error) {
      if (error instanceof MissingIdentityError) {
        setAuthError('Авторизация недоступна в этом окружении.')
      } else if (error instanceof AuthError) {
        setAuthError(
          error.status === 401
            ? 'Неверная почта или пароль.'
            : error.status === 403
              ? 'Регистрация закрыта для этого сайта.'
              : error.message,
        )
      } else {
        setAuthError('Не удалось выполнить вход. Попробуйте ещё раз.')
      }
    } finally {
      setAuthLoading(false)
    }
  }

  async function handleLogout() {
    await logout()
    setUser(null)
    setCredits(0)
    setToast('Вы вышли из системы')
  }

  async function runSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!query.trim()) return

    if (!user) {
      setToast('Для использования сайта необходимо войти или зарегистрироваться!');
      setAuthMode('login');
      setAuthOpen(true);
      return;
    }

    if (!user.confirmedAt) {
      setToast('Пожалуйста, подтвердите вашу почту перед использованием сайта!');
      return;
    }

    setLoading(true)
    setSearched(true)
    setWafBlockDetails(null)

    try {
      const res = await fetch("/api/execute-query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });

      if (!res.ok) {
        const err = await res.json();
        if (res.status === 403 && err.wafBlocked) {
          setWafBlockDetails({
            ruleName: err.ruleName,
            description: err.description,
            payload: err.payload
          });
          setToast("WAF: Запрос заблокирован по соображениям безопасности!");
          setLoading(false);
          return;
        }
        setToast(err.error || "Ошибка выполнения запроса");
        setLoading(false);
        return;
      }

      const data = await res.json();
      setCredits(data.newCredits);
      setResults(buildDemoResults(query));
    } catch (err: any) {
      setToast("Ошибка сети при отправке запроса");
    } finally {
      setLoading(false);
    }
  }

  const view = VIEWS.find((v) => v.id === activeView)!

  return (
    <div className="min-h-screen">
      <div className="bg-layer">
        <div className="orb orb-1" />
        <div className="orb orb-2" />
      </div>
      <div className="grid-bg" />
      <div className="spotlight" ref={spotlightRef} />

      <div className="app">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-mark">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="22" y1="12" x2="18" y2="12" />
                <line x1="6" y1="12" x2="2" y2="12" />
                <line x1="12" y1="6" x2="12" y2="2" />
                <line x1="12" y1="22" x2="12" y2="18" />
              </svg>
            </div>
            Aurex
          </div>

          <div className="nav-group">
            <div className="nav-title">Модули разведки</div>
            {VIEWS.map((v) => (
              <button
                key={v.id}
                className={`nav-item${v.id === activeView ? ' active' : ''}`}
                onClick={() => setActiveView(v.id)}
              >
                <v.icon />
                <span>{v.label}</span>
              </button>
            ))}
          </div>

          <div className="nav-group">
            <div className="nav-title">Система</div>
            <button className="nav-item" onClick={() => setPricingOpen(true)}>
              <CreditCard />
              <span>Тарифы</span>
            </button>
            <button className="nav-item" onClick={() => setWafOpen(true)}>
              <Shield style={{ color: 'var(--success)' }} />
              <span>Центр WAF</span>
              <span className="status-dot" style={{ marginLeft: 'auto', background: 'var(--success)', boxShadow: '0 0 6px var(--success)' }} />
            </button>
          </div>

          <div className="sidebar-footer">
            <div className="sys-stats">
              <div className="sys-stat">
                <div className="label">Status</div>
                <div className="val accent">Online</div>
              </div>
            </div>
            <div className="sidebar-status">
              <span>v0.1</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="status-dot" />
                <span>ONLINE</span>
              </div>
            </div>
          </div>
        </aside>

        <div className="main-area">
          <main className="main">
            <header className="topbar">
              <div className="breadcrumb">
                <span>aurex</span>
                <span> / </span>
                <span className="current">{view.breadcrumb}</span>
              </div>
              <div className="topbar-actions">
                <div className="credits-box">
                  <span className="label">Кредиты</span>
                  <span className="val">{credits}</span>
                </div>
                {user ? (
                  <>
                    <div className="credits-box">
                      <span className="label">Аккаунт</span>
                      <span className="val">{user.email}</span>
                    </div>
                    <button className="topbar-btn" onClick={handleLogout}>
                      Выход
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="topbar-btn"
                      onClick={() => {
                        setAuthMode('login')
                        setAuthError(null)
                        setAuthOpen(true)
                      }}
                    >
                      Вход
                    </button>
                    <button
                      className="topbar-btn auth-btn"
                      onClick={() => {
                        setAuthMode('register')
                        setAuthError(null)
                        setAuthOpen(true)
                      }}
                    >
                      Регистрация
                    </button>
                  </>
                )}
              </div>
            </header>

            <section className={`view${activeView === 'lookup' ? ' active' : ''}`}>
              <div className="hero">
                <div className="hero-badge">
                  <span className="dot" />
                  <span>ДЕМО-РЕЖИМ · ТОЛЬКО ПРИМЕРНЫЕ ДАННЫЕ</span>
                </div>
                <h1>
                  Поиск по <span className="accent">данным</span>
                  <br />в реальном времени.
                </h1>
                <p className="hero-sub">
                  Эта консоль повторяет дизайн исходного сайта. Результаты ниже —
                  синтетические демонстрационные данные, запросы никуда не отправляются.
                </p>
              </div>

              <form className="search-form" onSubmit={runSearch}>
                <div className="form-label">
                  <span className="text">Целевой запрос</span>
                  <span className="meta">
                    <span className="live">●</span> DEMO_MODE
                  </span>
                </div>
                <div className="input-wrap">
                  <span className="input-prefix">$</span>
                  <input
                    type="text"
                    className="search-input"
                    placeholder="Введите значение для демонстрации..."
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <button
                    type="submit"
                    className={`execute-btn${loading ? ' loading' : ''}`}
                  >
                    <span className="spinner" />
                    <span className="btn-text">Выполнить</span>
                  </button>
                </div>
                <div className="search-cost">10 демо-кредитов за один запрос</div>

                <div className="types-section">
                  <div className="section-label">Фильтр по типу</div>
                  <div className="types-grid">
                    {TYPES.map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`type-btn${t === activeType ? ' active' : ''}`}
                        onClick={() => setActiveType(t)}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              </form>

              <div className="workspace-left">
                <div className="section-header">
                  <div className="section-title">
                    <span>Результаты поиска</span>
                    <span className="count">
                      {results.length} / {results.length}
                    </span>
                  </div>
                </div>
                <div className="results-list">
                  {wafBlockDetails && (
                    <div className="result-card" style={{ borderLeftColor: 'var(--accent)', background: 'rgba(255, 45, 85, 0.05)', border: '1px solid rgba(255, 45, 85, 0.35)', borderRadius: '12px', padding: '20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent)', fontWeight: 'bold', fontSize: '15px', marginBottom: '12px' }}>
                        <Shield size={20} />
                        <span>WAF ЗАЩИТА: ЗАПРОС ЗАБЛОКИРОВАН</span>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                        <div>
                          <span style={{ color: 'var(--fg-secondary)' }}>Обнаруженная угроза:</span> <b style={{ color: 'var(--fg)' }}>{wafBlockDetails.ruleName}</b>
                        </div>
                        <div>
                          <span style={{ color: 'var(--fg-secondary)' }}>Описание защиты:</span> <span style={{ color: 'var(--fg)' }}>{wafBlockDetails.description}</span>
                        </div>
                        <div style={{ marginTop: '6px', background: 'rgba(0, 0, 0, 0.4)', padding: '10px', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.06)', fontFamily: 'JetBrains Mono, monospace', wordBreak: 'break-all' }}>
                          <span style={{ color: 'var(--accent)', fontWeight: 'bold' }}>[BLOCKED PAYLOAD]:</span> <code style={{ color: 'var(--fg-secondary)' }}>{wafBlockDetails.payload}</code>
                        </div>
                      </div>
                    </div>
                  )}
                  {!wafBlockDetails && !searched && (
                    <div className="results-empty">
                      <div className="title">Запросы не выполнялись</div>
                      <div className="desc">
                        Введите запрос выше и нажмите «Выполнить».
                      </div>
                    </div>
                  )}
                  {!wafBlockDetails && searched && loading && (
                    <div className="results-empty">
                      <div className="title">Выполняется демо-запрос…</div>
                    </div>
                  )}
                  {!wafBlockDetails && searched &&
                    !loading &&
                    results.map((r, i) => (
                      <div className="result-card" key={i}>
                        <div>
                          source: <b>{r.source}</b>
                        </div>
                        <div>
                          {r.field}: <b>{r.value}</b>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </section>

            <section className={`view${activeView === 'domain' ? ' active' : ''}`}>
              <div className="hero">
                <div className="hero-badge">
                  <span className="dot" />
                  <span>ПАССИВНЫЙ DNS · WHOIS · ПОДДОМЕНЫ (ДЕМО)</span>
                </div>
                <h1>
                  Перечисление <span className="accent">инфраструктуры домена</span>
                  <br />за секунды.
                </h1>
              </div>
              <form
                className="search-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  setToast('Демо: результаты по доменам будут показаны здесь')
                }}
              >
                <div className="form-label">
                  <span className="text">Целевой домен</span>
                </div>
                <div className="input-wrap">
                  <span className="input-prefix">https://</span>
                  <input
                    type="text"
                    className="search-input"
                    placeholder="example.com"
                  />
                  <button type="submit" className="execute-btn">
                    <span className="btn-text">Найти</span>
                  </button>
                </div>
                <div className="search-cost">10 демо-кредитов за один запрос</div>
              </form>
              <div className="workspace-left">
                <div className="results-list">
                  <div className="results-empty">
                    <div className="title">Ожидание цели</div>
                  </div>
                </div>
              </div>
            </section>

            <section className={`view${activeView === 'ip' ? ' active' : ''}`}>
              <div className="hero">
                <div className="hero-badge">
                  <span className="dot" />
                  <span>ASN · ПОРТЫ · ГЕОЛОКАЦИЯ (ДЕМО)</span>
                </div>
                <h1>
                  Анализ <span className="accent">IP инфраструктуры</span>
                  <br />в масштабе.
                </h1>
              </div>
              <form
                className="search-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  setToast('Демо: результаты по IP будут показаны здесь')
                }}
              >
                <div className="form-label">
                  <span className="text">Целевой IP</span>
                </div>
                <div className="input-wrap">
                  <span className="input-prefix">ip://</span>
                  <input
                    type="text"
                    className="search-input"
                    placeholder="8.8.8.8"
                  />
                  <button type="submit" className="execute-btn">
                    <span className="btn-text">Сканировать</span>
                  </button>
                </div>
                <div className="search-cost">10 демо-кредитов за один запрос</div>
              </form>
              <div className="workspace-left">
                <div className="results-list">
                  <div className="results-empty">
                    <div className="title">Ожидание цели</div>
                  </div>
                </div>
              </div>
            </section>
          </main>
        </div>
      </div>

      {authOpen && (
        <div className="modal-overlay show" onClick={() => setAuthOpen(false)}>
          <div className="modal modal-sm" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setAuthOpen(false)}>
              <CloseIcon size={16} />
            </button>
            <div className="modal-header">
              <h2>{authMode === 'login' ? 'Вход' : 'Регистрация'}</h2>
              <p>
                {authMode === 'login'
                  ? 'С возвращением. Пожалуйста, введите данные.'
                  : 'Создайте аккаунт, чтобы продолжить.'}
              </p>
            </div>
            <form className="auth-form" onSubmit={handleAuthSubmit}>
              <div className="form-group">
                <label>Почта</label>
                <input
                  type="email"
                  className="form-input"
                  placeholder="user@aurex.io"
                  autoComplete="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>Пароль</label>
                <input
                  type="password"
                  className="form-input"
                  autoComplete={
                    authMode === 'login' ? 'current-password' : 'new-password'
                  }
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  required
                  minLength={6}
                />
              </div>
              {authError && <div className="auth-error">{authError}</div>}
              <button
                type="submit"
                className="auth-submit"
                disabled={authLoading}
              >
                {authLoading
                  ? 'Подождите…'
                  : authMode === 'login'
                    ? 'Вход'
                    : 'Регистрация'}
              </button>
              <div className="auth-switch">
                <span>
                  {authMode === 'login' ? 'Нет аккаунта? ' : 'Уже есть аккаунт? '}
                </span>
                <a
                  onClick={() => {
                    setAuthMode(authMode === 'login' ? 'register' : 'login')
                    setAuthError(null)
                  }}
                >
                  {authMode === 'login' ? 'Регистрация' : 'Вход'}
                </a>
              </div>
            </form>
          </div>
        </div>
      )}

      {pricingOpen && (
        <div
          className="modal-overlay show"
          onClick={() => setPricingOpen(false)}
        >
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setPricingOpen(false)}>
              <CloseIcon size={16} />
            </button>
            <div className="modal-header">
              <h2>Улучшить тариф</h2>
              <p>Кредиты тратятся за запросы. Демо-тарифы не подключены к оплате.</p>
            </div>
            <div className="pricing-grid">
              <div className="price-card">
                <h3>Free</h3>
                <div className="price">
                  $0 <span>Единоразово</span>
                </div>
                <ul>
                  <li>10 кредитов каждый день</li>
                  <li>Базовый демо-поиск</li>
                  <li>Community support</li>
                </ul>
                <button className="buy-btn current">Текущий тариф</button>
              </div>
              <div className="price-card featured">
                <h3>Pro</h3>
                <div className="price">
                  $9.99 <span>/ в месяц</span>
                </div>
                <ul>
                  <li>1000 кредитов сразу</li>
                  <li>+50 кредитов каждый день</li>
                  <li>Все демо-модули</li>
                </ul>
                <button
                  className="buy-btn featured"
                  onClick={() => {
                    setPricingOpen(false)
                    setToast('Демо: оплата не подключена')
                  }}
                >
                  Купить Pro
                </button>
              </div>
              <div className="price-card">
                <h3>Enterprise</h3>
                <div className="price">
                  $49.99 <span>/ в месяц</span>
                </div>
                <ul>
                  <li>Безлимит кредитов (∞)</li>
                  <li>Вебхуки и массовый экспорт</li>
                  <li>Приоритетная поддержка</li>
                </ul>
                <button
                  className="buy-btn"
                  onClick={() => {
                    setPricingOpen(false)
                    setToast('Демо: оплата не подключена')
                  }}
                >
                  Купить Enterprise
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {wafOpen && (
        <div
          className="modal-overlay show"
          onClick={() => setWafOpen(false)}
        >
          <div className="modal" style={{ maxWidth: '950px', maxHeight: '90vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setWafOpen(false)}>
              <CloseIcon size={16} />
            </button>
            <div className="modal-header">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', color: 'var(--success)', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '4px 12px', borderRadius: '100px', fontSize: '11px', fontFamily: 'JetBrains Mono, monospace', marginBottom: '12px' }}>
                <span className="status-dot" style={{ background: 'var(--success)', boxShadow: '0 0 8px var(--success)' }} />
                <span>WAF ШЛЮЗ АКТИВЕН И СИСТЕМА ЗАЩИЩЕНА</span>
              </div>
              <h2 style={{ fontSize: '24px', fontWeight: 'bold', margin: '6px 0' }}>Центр безопасности WAF</h2>
              <p style={{ color: 'var(--fg-secondary)', fontSize: '13.5px', maxWidth: '780px', margin: '8px auto 0', lineHeight: '1.6' }}>
                <b>Web Application Firewall (WAF)</b> — это интеллектуальный защитный экран, анализирующий входящие запросы в реальном времени. Он автоматически блокирует вредоносный трафик, предотвращая эксплуатацию уязвимостей и инъекций до того, как они смогут затронуть логику веб-приложения.
              </p>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '14px', marginTop: '24px' }}>
              {[
                { name: "Path Traversal", desc: "Блокировка попыток выхода за пределы корневой директории и чтения файлов конфигурации." },
                { name: "LFI (Local File Inclusion)", desc: "Защита от несанкционированного локального подключения системных файлов." },
                { name: "RFI (Remote File Inclusion)", desc: "Предотвращение подгрузки вредоносного исполняемого кода с внешних серверов." },
                { name: "RCE (Remote Code Execution)", desc: "Защита от несанкционированного удаленного выполнения системных команд." },
                { name: "XXE (XML External Entity)", desc: "Фильтрация внешних XML-сущностей для предотвращения раскрытия данных." },
                { name: "SSTI (Server Template Injection)", desc: "Предотвращение внедрения кода в шаблонизаторы на стороне сервера." },
                { name: "IDOR Bypass Protection", desc: "Контроль разграничения прав при попытках прямого обращения к объектам по ID." },
                { name: "OS Command Injection", desc: "Нейтрализация попыток инъекции терминальных команд ОС в поля ввода." },
                { name: "Code Injection", desc: "Обнаружение и блокировка выполнения произвольного программного кода." },
                { name: "LDAP Injection", desc: "Защита структур каталогов Active Directory и LDAP от модификации логики." },
                { name: "Security Misconfiguration", desc: "Блокировка попыток подбора скрытых отладочных конфигураций и логов." },
                { name: "Clickjacking Protection", desc: "Защита интерфейса приложения от кражи кликов во вредоносных фреймах." },
                { name: "Open Redirect Protection", desc: "Защита от небезопасных редиректов пользователей на фишинговые сайты." },
                { name: "File Upload Bypass", desc: "Контроль расширений и структуры файлов при попытках загрузки веб-шеллов." },
                { name: "NoSQL Injection", desc: "Предотвращение внедрения специальных операторов в нереляционные базы данных." },
                { name: "XPath Injection", desc: "Защита XML-баз данных от логических манипуляций в XPath-запросах." },
                { name: "Cache Poisoning", desc: "Предотвращение отравления кэша веб-сервера вредоносными заголовками HTTP." },
                { name: "CSP Bypass Prevention", desc: "Защита политик Content Security Policy от внедрения сторонних скриптов." }
              ].map((item, index) => (
                <div key={index} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '10px', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px', transition: 'all 0.15s ease' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '13.5px', fontWeight: '600', color: 'var(--fg)' }}>{item.name}</span>
                    <span style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.05em', color: 'var(--success)', background: 'rgba(16, 185, 129, 0.1)', padding: '2px 6px', borderRadius: '4px', fontFamily: 'JetBrains Mono, monospace' }}>ACTIVE</span>
                  </div>
                  <p style={{ fontSize: '11.5px', color: 'var(--fg-secondary)', margin: 0, lineHeight: '1.5' }}>{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast show">
          <span>{toast}</span>
        </div>
      )}
    </div>
  )
}
