<?php

use function AbrDrive\env;

$host = env('SQL_HOST', 'localhost');
$ca = env('SQL_SSL_CA');
$options = [];
if ($ca !== '') {
    $options = [Pdo\Mysql::ATTR_SSL_CA => $ca, Pdo\Mysql::ATTR_SSL_VERIFY_SERVER_CERT => true];
}

return [
    'default' => 'mysql',
    'connections' => [
        'mysql' => [
            'driver' => 'mysql',
            'host' => $host,
            'ssl_servername' => $ca !== '' ? (env('SQL_SSL_SERVERNAME') ?: $host) : $host,
            'port' => env('SQL_PORT', '3306'),
            'database' => env('SQL_DB_NAME', 'file_manager'),
            'username' => env('SQL_USER'),
            'password' => env('SQL_PASSWORD'),
            'charset' => 'utf8mb4',
            'timezone' => '+00:00',
            'options' => $options + [PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC],
        ],
    ],
];
