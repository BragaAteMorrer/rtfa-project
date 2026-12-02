<?php
use App\Kernel;
$secretFile = dirname(__DIR__).'/var/app-secret';
if (!isset($_SERVER['APP_SECRET']) && !isset($_ENV['APP_SECRET']) && getenv('APP_SECRET') === false && is_file($secretFile)) {
    $secret = trim((string) file_get_contents($secretFile));
    if ($secret !== '') { $_SERVER['APP_SECRET'] = $_ENV['APP_SECRET'] = $secret; }
}
require_once dirname(__DIR__).'/vendor/autoload_runtime.php';
return function (array $context) { return new Kernel($context['APP_ENV'] ?? 'prod', (bool) ($context['APP_DEBUG'] ?? false)); };
