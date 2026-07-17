import { pgTable, text, timestamp, integer } from "drizzle-orm/pg-core";

export const userCredits = pgTable("user_credits", {
  userId: text("user_id").primaryKey(), // Netlify Identity user ID
  email: text("email").notNull(),
  credits: integer("credits").notNull().default(100), // Default 100 credits as requested
  lastDailyClaim: timestamp("last_daily_claim").defaultNow(),
  signupIp: text("signup_ip"), // IP address on signup/first use to prevent multi-account bypass
  createdAt: timestamp("created_at").defaultNow(),
});

export const registeredIps = pgTable("registered_ips", {
  ip: text("ip").primaryKey(),
  userId: text("user_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});
