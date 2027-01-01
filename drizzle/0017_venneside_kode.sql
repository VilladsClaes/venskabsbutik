CREATE TABLE `friend_passcode_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_id` integer NOT NULL,
	`ip_hash` text NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `friend_passcode_attempts_customer_idx` ON `friend_passcode_attempts` (`customer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `friend_passcode_attempts_ip_idx` ON `friend_passcode_attempts` (`customer_id`,`ip_hash`,`created_at`);--> statement-breakpoint
ALTER TABLE `customers` ADD `friend_passcode_hash` text;--> statement-breakpoint
ALTER TABLE `customers` ADD `friend_passcode_set_at` integer;--> statement-breakpoint
ALTER TABLE `customers` ADD `friend_passcode_version` integer DEFAULT 0 NOT NULL;