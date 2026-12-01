CREATE TABLE `app_meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `curriculum_editions` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`subject_code` text NOT NULL,
	`stage` text NOT NULL,
	`publisher` text,
	`source` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `curriculum_editions_code_unique` ON `curriculum_editions` (`code`);--> statement-breakpoint
CREATE INDEX `curriculum_editions_lookup_idx` ON `curriculum_editions` (`stage`,`subject_code`,`sort`);--> statement-breakpoint
CREATE TABLE `curriculum_nodes` (
	`id` text PRIMARY KEY NOT NULL,
	`volume_id` text NOT NULL,
	`parent_id` text,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `curriculum_nodes_volume_idx` ON `curriculum_nodes` (`volume_id`,`parent_id`,`sort`);--> statement-breakpoint
CREATE TABLE `curriculum_volumes` (
	`id` text PRIMARY KEY NOT NULL,
	`edition_id` text NOT NULL,
	`grade` integer NOT NULL,
	`volume` text NOT NULL,
	`title` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `curriculum_volumes_edition_idx` ON `curriculum_volumes` (`edition_id`,`grade`,`sort`);--> statement-breakpoint
CREATE TABLE `notebook_chapters` (
	`id` text PRIMARY KEY NOT NULL,
	`notebook_id` text NOT NULL,
	`parent_id` text,
	`curriculum_node_id` text,
	`name` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notebook_chapters_notebook_idx` ON `notebook_chapters` (`notebook_id`,`parent_id`,`sort`);--> statement-breakpoint
CREATE TABLE `notebooks` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`title` text NOT NULL,
	`subject_id` integer NOT NULL,
	`stage` text DEFAULT 'other' NOT NULL,
	`grade` integer,
	`edition_id` text,
	`color` text DEFAULT '#2f6fed' NOT NULL,
	`intro` text,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notebooks_user_idx` ON `notebooks` (`user_id`,`sort`,`created_at`);--> statement-breakpoint
ALTER TABLE `attempts` ADD `mode` text;--> statement-breakpoint
ALTER TABLE `captures` ADD `notebook_id` text;--> statement-breakpoint
ALTER TABLE `captures` ADD `chapter_id` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `notebook_id` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `chapter_id` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `original_key` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `answer_key` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `answer_text` text;--> statement-breakpoint
ALTER TABLE `users` ADD `password_hash` text;