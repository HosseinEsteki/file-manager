# AbrDrive hosting setup

1. Extract this ZIP into a private directory on the host. Set the domain or subdomain document root to the `dist/` folder inside the package. Keep `backend/`, `drizzle/`, `.env`, and `uploads/` outside the public web root when your hosting panel allows it.
2. The host needs HTTPS, PHP 8.2+ (64-bit), `pdo_mysql`, `mbstring`, `openssl`, `sodium`, and Argon2id support. Apache needs `mod_rewrite` and permission for the included `.htaccess`. For Nginx, route `/api` and `/api/*` to `dist/api.php`, pass the `Authorization` header to PHP, and route UI paths to `dist/index.html`.
3. Open the private `.env` and fill in `SQL_PASSWORD`. The supplied database values are already present. Make sure PHP can connect to MySQL and write to `uploads/`.
4. For a new empty database, import `drizzle/0000_fine_warbird.sql` once using phpMyAdmin. For an existing installation, restore the MySQL backup and the old `uploads/` directory instead of importing the initial schema again. Keep the old `SESSION_SECRET` if existing sessions must remain valid.
5. After deployment, test login and upload. Confirm that `.env` cannot be downloaded from the browser. Set the PHP/web-server request limit to at least 8 MB for resumable upload chunks and increase ordinary upload limits as needed.
