/* Install as ONE consumer file in the existing authorized 593 observer project.
 * Reads the ORIGINAL Factory registry/control; never writes Drive/593/Factory.
 * Connection JSON belongs only in Script Properties, never this public file.
 * No external customer messaging, paid service, new web app or GitHub token.
 */
function alexFactoryPrepare_(index,control,sizes,observed,indexUpdated,version) {
  var authority=control.campaign_execution_authority_20261207;
  var standing=control.signature_standing_commercial_authorization;
  if(index.schema!=='SIGNATURE_LIBRARY_INDEX_V1'||index.producer!=='EXISTING_SIGNATURE_FACTORY_ONLY'||!authority||authority.campaign_id!=='navidad'||authority.approved_and_current_commercially_eligible_only!==true||!standing||standing.approved_by_DG!==true||standing.technical_quality_rejections_override!==true)throw Error('ORIGINAL_APPROVAL_REQUIRED');
  var entries=(index.banners||[]).filter(function(e){return e.kind==='PNG'&&e.variant==='general'&&e.graphic_campaign==='navidad'&&e.state==='READBACK_VERIFIED'&&e.native_source_readback_verified===true&&e.destination_raw_readback_verified===true&&e.provider_sha256_matches_native===true&&!e.source_conflict_hold&&!e.historical_retained_due_to_source_conflict;});
  var wanted={},proof={},revoked={};entries.forEach(function(e){wanted[e.sha256]=e;});
  var visual=['bordes_estilizados','sin_fondo_blanco_residual','sin_halos','sin_perfiles_defectuosos','fidelidad_producto','informacion_comercial_intacta','calidad_signature'];
  function walk(o){
    if(!o||typeof o!=='object')return;
    if(Array.isArray(o)){o.forEach(walk);return;}
    var h=o.sha256,e=wanted[h];
    if(e){
      if(o.revoked===true||o.technical_rejection===true||o.approval_revoked===true)revoked[h]=true;
      var q=o.quality_review||{},composition=q.composition_review||{},criteria=composition.criteria||{},target=o.target||o.native_target;
      if(o.approved_by_DG===true&&o.readback_verified===true&&target&&target.sku===e.sku&&q.identity&&q.identity.png_sha256===h&&visual.every(function(k){return q.criteria&&q.criteria[k]===true;})&&composition.actual_primary_and_final_viewed===true&&composition.reviewed_png_sha256===h&&Object.keys(criteria).length>=7&&Object.keys(criteria).every(function(k){return criteria[k]===true;}))proof[h]=target;
    }
    Object.keys(o).forEach(function(k){walk(o[k]);});
  }
  walk(control);
  var products=[],files=[],seen={};
  entries.forEach(function(e){
    var t=proof[e.sha256],size=sizes[e.file_id];
    if(!t||revoked[e.sha256]||seen[e.sku]||!(size>24&&size<=2000000))return;
    seen[e.sku]=true;
    // The existing phone/tablet templates print gifts. Approval of a graphic
    // does not confirm that a gift is still available or its conditions met.
    var gift=/^(TELF|TABL)/.test(e.sku),giftCurrent=t.promotion_current===true&&t.promotion_conditions_verified===true&&t.gift_availability_confirmed===true;
    var p={sku:e.sku,sha256:e.sha256,bytes_count:size,variant:'general',native_approved:true,claims_status:gift&&!giftCurrent?'gift_unconfirmed':'verified',promo_cash_cents:t.promo_cash_cents,pvp_card_cents:t.pvp_cents,printed_cut_date:e.artifact_printed_cut,identity:e.title};
    products.push(p);files.push({sku:e.sku,id:e.file_id,sha256:e.sha256,bytes_count:size});
  });
  return {manifest:{schema:'conectatech.alex.factory-consumer.v1',campaign:'navidad',version:version,original_registry_only:true,approval_preserved:true,automatic_customer_delivery:false,observed_at:observed,index_updated_at:indexUpdated,products:products},files:files};
}
function alexFactoryConnection_(){
  var c=JSON.parse(PropertiesService.getScriptProperties().getProperty('ALEX_SIGNATURE_CONNECTION')||'null');
  if(!c||c.schema!=='conectatech.alex.factory-connection.v1'||c.worker!=='https://conectatech-comercial-piloto.conectatech-ecu.workers.dev'||!/^[a-f0-9]{64}$/.test(c.consumer_key)||!c.index_id||!c.control_id)throw Error('PRIVATE_CONNECTION_REQUIRED');return c;
}
function alexFactoryRequest_(c,path,method,body,type){
  var o={method:method,headers:{Authorization:'Bearer '+c.consumer_key},followRedirects:false,muteHttpExceptions:true};
  if(body!==undefined){o.contentType=type||'application/json';o.payload=body;}
  var r=UrlFetchApp.fetch(c.worker+'/alex/signature/library/'+path,o);
  if(r.getResponseCode()!==200)throw Error('ALEX_CONSUMER_HTTP_'+r.getResponseCode());return r;
}
function alexFactorySync(){
  var lock=LockService.getUserLock();if(!lock.tryLock(1))return;
  try{
    var c=alexFactoryConnection_(),indexFile=DriveApp.getFileById(c.index_id),controlFile=DriveApp.getFileById(c.control_id);
    if(indexFile.getSize()>1000000||controlFile.getSize()>40000000)throw Error('ORIGINAL_SOURCE_SIZE_LIMIT');
    var indexText=indexFile.getBlob().getDataAsString(),control=JSON.parse(controlFile.getBlob().getDataAsString()),index=JSON.parse(indexText),sizes={};
    (index.banners||[]).filter(function(e){return e.variant==='general';}).forEach(function(e){sizes[e.file_id]=DriveApp.getFileById(e.file_id).getSize();});
    var version=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,indexText+'\n'+controlFile.getLastUpdated().toISOString()).map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join('');
    var data=alexFactoryPrepare_(index,control,sizes,new Date().toISOString(),indexFile.getLastUpdated().toISOString(),version);
    data.manifest.upstream={index_id:c.index_id,control_id:c.control_id};
    alexFactoryRequest_(c,'manifest','post',JSON.stringify(data.manifest));
    var installed=JSON.parse(alexFactoryRequest_(c,'manifest','get').getContentText());
    var hubResponse=UrlFetchApp.fetch('https://conectatech-ec.github.io/datos-593/corte-comercial-publico-validado.json',{followRedirects:false,muteHttpExceptions:true});if(hubResponse.getResponseCode()!==200)throw Error('HUB_UNAVAILABLE');
    var hub=JSON.parse(hubResponse.getContentText()),uploaded=0,pending=0,failed=0;
    data.files.forEach(function(f){try{
      var p=data.manifest.products.filter(function(p){return p.sku===f.sku;})[0],old=installed.products.filter(function(p){return p.sku===f.sku;})[0],price=hub.productos[f.sku];
      if(p.claims_status!=='verified'||!price||price.stock<=0||price.promo_centavos!==p.promo_cash_cents||price.pvp_centavos!==p.pvp_card_cents||old&&old.ready)return;
      if(uploaded>=4){pending++;return;}
      var b=DriveApp.getFileById(f.id).getBlob().getBytes(),sha=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b).map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join('');
      if(b.length!==f.bytes_count||sha!==f.sha256)throw Error('ORIGINAL_EXACT_PNG_MISMATCH');
      alexFactoryRequest_(c,'upload/'+f.sku,'post',b,'image/png');
      var readback=alexFactoryRequest_(c,'asset/'+f.sku+'/'+f.sha256+'.png','get').getContent();
      var got=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,readback).map(function(n){return ('0'+((n+256)%256).toString(16)).slice(-2);}).join('');if(got!==f.sha256)throw Error('ALEX_EXACT_READBACK_MISMATCH');uploaded++;
    }catch(error){failed++;}
    });
    var receipt={at:new Date().toISOString(),registered:data.manifest.products.length,uploaded:uploaded,pending:pending,failed:failed,automatic_customer_sends:0};PropertiesService.getScriptProperties().setProperty('ALEX_SIGNATURE_LAST_RESULT',JSON.stringify(receipt));console.log(JSON.stringify(receipt));
  }catch(e){PropertiesService.getScriptProperties().setProperty('ALEX_SIGNATURE_LAST_RESULT',JSON.stringify({at:new Date().toISOString(),error:'SIGNATURE_SYNC_FAILED',automatic_customer_sends:0}));throw Error('SIGNATURE_SYNC_FAILED');}finally{lock.releaseLock();}
}
function alexFactoryInstall(){
  alexFactoryConnection_();alexFactorySync();
  if(!ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='alexFactorySync';}))ScriptApp.newTrigger('alexFactorySync').timeBased().everyHours(1).create();
}
function alexFactoryStop(){ScriptApp.getProjectTriggers().filter(function(t){return t.getHandlerFunction()==='alexFactorySync';}).forEach(function(t){ScriptApp.deleteTrigger(t);});}
