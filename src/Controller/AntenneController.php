<?php
namespace App\Controller;
use Symfony\Component\HttpFoundation\JsonResponse;
final class AntenneController
{
    public function __invoke(): JsonResponse
    {
        $now = microtime(true);
        $path = dirname(__DIR__, 2).'/var/schedule.json';
        $entries = is_file($path) ? json_decode(file_get_contents($path), true) : [];
        $current = null;
        foreach (is_array($entries) ? $entries : [] as $entry) {
            if (!is_array($entry) || !isset($entry['start'], $entry['duration'], $entry['file'], $entry['title'])) continue;
            $start = strtotime($entry['start']);
            $duration = (float) $entry['duration'];
            if ($start === false || $duration <= 0 || !preg_match('/^[a-zA-Z0-9_-]+\.webm$/D', $entry['file'])) continue;
            if ($now >= $start && $now < $start + $duration && is_file(dirname(__DIR__,2).'/public/media/'.$entry['file'])) {
                $current = ['title'=>$entry['title'], 'url'=>'/media/'.$entry['file'], 'start'=>$start, 'end'=>$start+$duration];
                break;
            }
        }
        return new JsonResponse(['serverTime'=>$now,'program'=>$current], 200, ['Cache-Control'=>'no-store']);
    }
}
