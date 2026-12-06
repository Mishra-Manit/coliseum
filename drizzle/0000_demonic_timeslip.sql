CREATE TABLE "collector_markets" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "collector_markets_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"ticker" text NOT NULL,
	"side" text NOT NULL,
	"entry_time" timestamp with time zone NOT NULL,
	"close_time" timestamp with time zone,
	"entry_price" smallint NOT NULL,
	"entry_volume" integer DEFAULT 0 NOT NULL,
	"entry_open_interest" integer DEFAULT 0 NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"event_ticker" text DEFAULT '' NOT NULL,
	"event_title" text DEFAULT '' NOT NULL,
	"series_ticker" text DEFAULT '' NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"rules_primary" text DEFAULT '' NOT NULL,
	"resolved_at" timestamp with time zone,
	"result" text,
	"close_price" smallint,
	CONSTRAINT "ck_collector_markets_resolution_pair" CHECK (num_nonnulls("collector_markets"."resolved_at", "collector_markets"."result") IN (0, 2)),
	CONSTRAINT "ck_collector_markets_close_price_resolved" CHECK ("collector_markets"."close_price" IS NULL OR "collector_markets"."resolved_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "collector_observations" (
	"ts" timestamp with time zone NOT NULL,
	"market_id" integer NOT NULL,
	"volume" integer DEFAULT 0 NOT NULL,
	"open_interest" integer DEFAULT 0 NOT NULL,
	"yes_bid" smallint,
	"yes_ask" smallint,
	"no_bid" smallint,
	"no_ask" smallint,
	"status" text DEFAULT '' NOT NULL,
	"last_price" smallint,
	"yes_bid_size" integer DEFAULT 0 NOT NULL,
	"yes_ask_size" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "pk_collector_observations" PRIMARY KEY("market_id","ts")
);
--> statement-breakpoint
ALTER TABLE "collector_observations" ADD CONSTRAINT "collector_observations_market_id_collector_markets_id_fk" FOREIGN KEY ("market_id") REFERENCES "public"."collector_markets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_collector_markets_ticker_side" ON "collector_markets" USING btree ("ticker","side");