<?php
namespace App\Service;

final class TrafficImport
{
    private static function xml(string $data): \SimpleXMLElement
    {
        if(strlen($data)>8388608||preg_match('/<!DOCTYPE|<!ENTITY/i',$data))throw new \InvalidArgumentException('XML non autorisé');
        $xml=simplexml_load_string($data,\SimpleXMLElement::class,LIBXML_NONET|LIBXML_NOERROR|LIBXML_NOWARNING);
        if(!$xml)throw new \InvalidArgumentException('Classeur XML invalide');
        return $xml;
    }
    private static function member(\ZipArchive $zip,string $name): string
    {
        $stat=$zip->statName($name);
        if(!$stat||$stat['size']>8388608)throw new \InvalidArgumentException('Feuille absente ou trop volumineuse');
        $data=$zip->getFromName($name,8388609);
        if($data===false)throw new \InvalidArgumentException('Lecture impossible');
        return $data;
    }
    public static function read(string $path,string $format,int $sheet=1): array
    {
        if(filesize($path)>8388608)throw new \InvalidArgumentException('Classeur limité à 8 Mio');
        if($format==='csv'||$format==='tsv'){
            $handle=fopen($path,'rb');if(!$handle)throw new \RuntimeException('Lecture impossible');
            try{
                $line=fgets($handle,65536);rewind($handle);
                $delimiter=$format==='tsv'?"\t":(substr_count($line?:'',';')>=substr_count($line?:'',',')?';':',');
                $rows=[];
                while(($row=fgetcsv($handle,0,$delimiter,'"',''))!==false){
                    if(count($rows)>=5001||count($row)>100)throw new \InvalidArgumentException('Tableau limité à 5000 lignes et 100 colonnes');
                    $rows[]=array_map(fn($v)=>substr((string)$v,0,2000),$row);
                }
                if(isset($rows[0][0]))$rows[0][0]=preg_replace('/^\xEF\xBB\xBF/','',$rows[0][0]);
                return $rows;
            }finally{fclose($handle);}
        }
        if($format!=='xlsx'||!class_exists(\ZipArchive::class)||!function_exists('simplexml_load_string'))throw new \InvalidArgumentException('Importer un CSV si les extensions ZIP/XML ne sont pas disponibles');
        $zip=new \ZipArchive();
        if($zip->open($path,\ZipArchive::RDONLY)!==true)throw new \InvalidArgumentException('Classeur XLSX invalide');
        try{
            $shared=[];
            if($zip->locateName('xl/sharedStrings.xml')!==false){
                $xml=self::xml(self::member($zip,'xl/sharedStrings.xml'));
                foreach($xml->xpath('//*[local-name()="si"]') as $si){
                    $value='';foreach($si->xpath('.//*[local-name()="t"]') as $t)$value.=(string)$t;
                    $shared[]=substr($value,0,2000);
                }
            }
            $book=self::xml(self::member($zip,'xl/workbook.xml'));
            $sheets=$book->xpath('//*[local-name()="sheet"]');
            if(!isset($sheets[$sheet-1]))throw new \InvalidArgumentException('Feuille introuvable');
            $rid=(string)$sheets[$sheet-1]->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships')['id'];
            $rels=self::xml(self::member($zip,'xl/_rels/workbook.xml.rels'));
            $target='';
            foreach($rels->xpath('//*[local-name()="Relationship"]') as $rel)if((string)$rel['Id']===$rid)$target=(string)$rel['Target'];
            $target=str_starts_with($target,'/')?ltrim($target,'/'):'xl/'.$target;
            if(!preg_match('~^xl/worksheets/[A-Za-z0-9_.-]+\.xml$~D',$target))throw new \InvalidArgumentException('Feuille non prise en charge');
            $xml=self::xml(self::member($zip,$target));$rows=[];
            foreach($xml->xpath('//*[local-name()="sheetData"]/*[local-name()="row"]') as $row){
                if(count($rows)>=5001)throw new \InvalidArgumentException('Trop de lignes');
                $cells=[];
                foreach($row->xpath('./*[local-name()="c"]') as $cell){
                    if(!preg_match('/^([A-Z]+)[0-9]+$/D',(string)$cell['r'],$m))continue;
                    $col=0;foreach(str_split($m[1]) as $letter)$col=$col*26+ord($letter)-64;
                    if($col>100)throw new \InvalidArgumentException('Trop de colonnes');
                    $v=$cell->xpath('./*[local-name()="v"]');$value=isset($v[0])?(string)$v[0]:'';
                    if((string)$cell['t']==='s')$value=$shared[(int)$value]??'';
                    elseif((string)$cell['t']==='inlineStr'){$value='';foreach($cell->xpath('.//*[local-name()="t"]') as $t)$value.=(string)$t;}
                    $cells[$col-1]=substr($value,0,2000);
                }
                if($cells){$filled=array_fill(0,max(array_keys($cells))+1,'');foreach($cells as $i=>$v)$filled[$i]=$v;$rows[]=$filled;}
            }
            return $rows;
        }finally{$zip->close();}
    }
}
