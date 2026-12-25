CREATE TABLE `items` (
	`id` int AUTO_INCREMENT NOT NULL,
	`owner_id` int NOT NULL,
	`parent_id` int,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`mime_type` text,
	`size_bytes` bigint NOT NULL DEFAULT 0,
	`storage_key` text,
	`is_starred` boolean NOT NULL DEFAULT false,
	`is_trashed` boolean NOT NULL DEFAULT false,
	`trashed_at` timestamp,
	`is_shared` boolean NOT NULL DEFAULT false,
	`share_token` varchar(64) character set utf8mb4 collate utf8mb4_bin,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `items_id` PRIMARY KEY(`id`),
	CONSTRAINT `items_share_token_unique` UNIQUE(`share_token`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`uid` varchar(255) character set utf8mb4 collate utf8mb4_bin NOT NULL,
	`username` varchar(32),
	`password_hash` text,
	`role` varchar(32) NOT NULL DEFAULT 'user',
	`email` text NOT NULL,
	`display_name` text,
	`photo_url` text,
	`storage_quota_bytes` bigint NOT NULL DEFAULT 5368709120,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_uid_unique` UNIQUE(`uid`),
	CONSTRAINT `users_username_unique` UNIQUE(`username`)
);
--> statement-breakpoint
ALTER TABLE `items` ADD CONSTRAINT `items_owner_id_users_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `items_owner_parent_idx` ON `items` (`owner_id`,`parent_id`);--> statement-breakpoint
CREATE INDEX `items_owner_trashed_idx` ON `items` (`owner_id`,`is_trashed`);--> statement-breakpoint
CREATE INDEX `items_owner_starred_idx` ON `items` (`owner_id`,`is_starred`);