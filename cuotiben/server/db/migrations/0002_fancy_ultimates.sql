ALTER TABLE `attempts` ADD `answer_text` text;--> statement-breakpoint
ALTER TABLE `attempts` ADD `audio_key` text;--> statement-breakpoint
ALTER TABLE `attempts` ADD `transcript` text;--> statement-breakpoint
ALTER TABLE `attempts` ADD `grade_source` text DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE `attempts` ADD `ai_feedback` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `question_type` text DEFAULT 'subjective' NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `options_json` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `blank_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `questions` ADD `answer_key` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `answer_image_key` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `grade` integer;--> statement-breakpoint
ALTER TABLE `questions` ADD `term` integer;--> statement-breakpoint
ALTER TABLE `questions` ADD `unit_name` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `retell_md` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `summary_md` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `retell_audio_key` text;--> statement-breakpoint
ALTER TABLE `questions` ADD `last_ai_grade_json` text;--> statement-breakpoint
CREATE INDEX `questions_user_curriculum_idx` ON `questions` (`user_id`,`grade`,`term`,`status`);