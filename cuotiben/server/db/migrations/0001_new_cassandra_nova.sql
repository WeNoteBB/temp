ALTER TABLE `captures` ADD `client_key` text;--> statement-breakpoint
CREATE UNIQUE INDEX `captures_user_client_idx` ON `captures` (`user_id`,`client_key`);