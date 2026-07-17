CREATE TABLE "registered_ips" (
	"ip" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"created_at" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE "user_credits" (
	"user_id" text PRIMARY KEY,
	"email" text NOT NULL,
	"credits" integer DEFAULT 100 NOT NULL,
	"last_daily_claim" timestamp DEFAULT now(),
	"signup_ip" text,
	"created_at" timestamp DEFAULT now()
);
