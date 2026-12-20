CREATE TABLE `archive_conversations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_id` integer NOT NULL,
	`source` text NOT NULL,
	`handle` text NOT NULL,
	`message_count` integer DEFAULT 0 NOT NULL,
	`messages` text DEFAULT '' NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `archive_conversations_person_idx` ON `archive_conversations` (`customer_id`,`source`,`handle`);