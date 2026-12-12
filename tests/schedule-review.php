<?php
require dirname(__DIR__).'/src/Service/ScheduleReview.php';
use App\Service\ScheduleReview as R;
$r=R::submit([['title'=>'Test']],'abc','programmer',100);
if(!R::canPublish($r,'abc')||R::canPublish($r,'def'))throw new RuntimeException('Revision check');
if(isset(R::summary($r)['entries'])||R::summary($r)['count']!==1)throw new RuntimeException('Summary');
$r['status']='published';if(R::canPublish($r,'abc'))throw new RuntimeException('Replay accepted');
echo "Schedule review tests OK\n";
