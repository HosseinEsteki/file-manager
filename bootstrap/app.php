<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

require_once __DIR__ . '/../backend/bootstrap.php';
require_once __DIR__ . '/../backend/auth.php';
require_once __DIR__ . '/../backend/items.php';
require_once __DIR__ . '/../backend/files.php';

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(using: static function () {
        require base_path('routes/drive.php');
    }, commands: __DIR__ . '/../routes/console.php')
    ->withMiddleware(static function (Middleware $middleware) {
        $middleware->remove([
            Illuminate\Foundation\Http\Middleware\TrimStrings::class,
            Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull::class,
        ]);
    })
    ->withExceptions(static function (Exceptions $exceptions) {
        $exceptions->dontReport([AbrDrive\ApiError::class]);
        $exceptions->render(static function (Throwable $error, Request $request) {
            if (!$request->is('api', 'api/*')) return null;
            if ($error instanceof AbrDrive\ApiError) {
                return AbrDrive\jsonReply(['error' => $error->getMessage()], $error->getCode());
            }
            if ($error instanceof HttpExceptionInterface) {
                $status = $error->getStatusCode();
                $message = match ($status) {
                    404 => 'مسیر API یافت نشد.',
                    405 => 'روش درخواست مجاز نیست.',
                    413 => 'حجم درخواست بیش از حد مجاز است.',
                    default => 'درخواست انجام نشد.',
                };
                return AbrDrive\jsonReply(['error' => $message], $status, $error->getHeaders());
            }
            return AbrDrive\jsonReply(['error' => 'خطای داخلی سرور.'], 500);
        });
    })
    ->create();
