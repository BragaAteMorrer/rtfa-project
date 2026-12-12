<?php
namespace App\Service;
final class ScheduleReview
{
    public static function submit(array $entries,string $revision,string $actor,int $now):array
    {
        return ['id'=>bin2hex(random_bytes(12)),'entries'=>$entries,'revision'=>$revision,'actor'=>$actor,'at'=>gmdate('c',$now),'status'=>'pending'];
    }
    public static function canPublish(array $review,string $revision):bool
    {
        return ($review['status']??null)==='pending'&&is_string($review['revision']??null)&&hash_equals($revision,$review['revision']);
    }
    public static function summary(array $review):array
    {
        $review['count']=count($review['entries']??[]);unset($review['entries']);return $review;
    }
}
