<?php
if(PHP_SAPI!=='cli')exit(1);
$var=dirname(__DIR__).'/var';
if(!is_dir($var)&&!mkdir($var,0700,true))exit(1);
$password=rtrim((string)fgets(STDIN),"\r\n");
if(strlen($password)<14||strlen($password)>72){fwrite(STDERR,"Mot de passe : 14 à 72 octets.\n");exit(1);}
$hash=password_hash($password,PASSWORD_DEFAULT);
umask(0077);
$tmp=tempnam($var,'password-');
if($tmp===false||file_put_contents($tmp,$hash."\n")===false){fwrite(STDERR,"Écriture impossible.\n");exit(1);}
chmod($tmp,0600);
if(!rename($tmp,$var.'/regie-password')){unlink($tmp);exit(1);}
echo "Mot de passe de la régie configuré. Les anciennes sessions seront invalidées.\n";

