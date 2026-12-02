<?php
use App\Kernel;
use Symfony\Component\HttpFoundation\Request;
require_once dirname(__DIR__).'/vendor/autoload.php';
$releaseFile = __DIR__.'/release.txt';
if (is_readable($releaseFile)) {
    $releaseId = trim((string) file_get_contents($releaseFile));
    if (preg_match('/^[0-9a-f]{40}$/D', $releaseId)) header('X-RTFA-Release: '.$releaseId);
}

$secret = $_SERVER['APP_SECRET'] ?? $_ENV['APP_SECRET'] ?? getenv('APP_SECRET');
$secretFile = dirname(__DIR__).'/var/app-secret';
if ((!is_string($secret) || $secret === '') && is_readable($secretFile)) {
    $secret = trim((string) file_get_contents($secretFile));
}
if (!is_string($secret) || $secret === '') {
    error_log('RTFA: APP_SECRET is missing');
    http_response_code(500);
    exit('Application unavailable');
}
$_SERVER['APP_SECRET'] = $_ENV['APP_SECRET'] = $secret;
$env = $_SERVER['APP_ENV'] ?? $_ENV['APP_ENV'] ?? getenv('APP_ENV') ?: 'prod';
try {
    $kernel = new Kernel($env, false);
    $request = Request::createFromGlobals();
    $response = $kernel->handle($request, \Symfony\Component\HttpKernel\HttpKernelInterface::MAIN_REQUEST, false);
    $response->send();
    $kernel->terminate($request, $response);
} catch (\Symfony\Component\HttpKernel\Exception\HttpExceptionInterface $e) {
    http_response_code($e->getStatusCode());
    foreach ($e->getHeaders() as $name => $value) header($name.': '.$value);
    echo 'HTTP '.$e->getStatusCode();
} catch (\Throwable $e) {
    error_log((string) $e);
    http_response_code(500);
    echo 'Application unavailable';
}
