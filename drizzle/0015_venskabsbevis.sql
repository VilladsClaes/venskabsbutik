ALTER TABLE `friendship_subscriptions` ADD `friend_type` text DEFAULT 'naer_ven' NOT NULL;--> statement-breakpoint
ALTER TABLE `friendship_subscriptions` ADD `customer_id` integer REFERENCES customers(id) ON DELETE SET NULL;--> statement-breakpoint
CREATE INDEX `friendship_subscriptions_customer_idx` ON `friendship_subscriptions` (`customer_id`);--> statement-breakpoint
ALTER TABLE `interactions` ADD `approved` integer DEFAULT true NOT NULL;