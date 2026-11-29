#!/usr/bin/env python3
"""Repair only the installed receiver's persistent retry budget.

Use the existing scoped_content CFClient; never write bindings, schedules,
other modules, report bytes, credentials or private module contents to logs.
"""
import hashlib,importlib.util,json,os,sys
from dataclasses import replace
from pathlib import Path

ROOT=Path(__file__).resolve().parent
NAME='commercial-reception.mjs'
BEFORE_SHA='10e5705d99c34fd98719f6ec19f2ae07d528e45fc3c18dcba8ac229c15653668'
AFTER_SHA='0b318288599869b3d6030c1dbca1930a2cbe8ed3fda0358426015bdce3503a92'
AUTHORIZATION='DG29_REPARAR_REINTENTOS_593_V1'

def sha(body):return hashlib.sha256(body).hexdigest()

def guard(env):
    if env.get('GITHUB_REF')!='refs/heads/automatizacion/piloto-cloud-3sku-20261015':raise ValueError('EXISTING_PILOT_BRANCH_REQUIRED')
    if env.get('CF_FREE_ONLY_CONFIRMED')!='true':raise ValueError('FREE_ONLY_REQUIRED')
    if env.get('CT593_INSTALL_AUTHORIZATION')!=AUTHORIZATION:raise ValueError('RETRY_REPAIR_AUTHORIZATION_REQUIRED')
    if env.get('GITHUB_RUN_ATTEMPT')!='1':raise ValueError('RETRY_REPAIR_NOT_REENTRANT')

def indexed(bundle):
    parts={p.name:p for p in bundle.parts}
    if len(parts)!=len(bundle.parts) or bundle.entrypoint!='worker.mjs' or not {'worker.mjs',NAME}<=parts.keys():raise ValueError('BUNDLE_LAYOUT_CHANGED')
    return parts

def change(bundle,expected,body,Bundle):
    parts=indexed(bundle)
    if sha(parts[NAME].body)!=expected:raise ValueError('RETRY_RECEIVER_BASE_CHANGED')
    return Bundle(bundle.entrypoint,tuple(replace(p,body=body,headers=tuple((k,str(len(body)) if k.lower()=='content-length' else v) for k,v in p.headers)) if p.name==NAME else p for p in bundle.parts))

def reviewed_body():
    spec=importlib.util.spec_from_file_location('reviewed_receiver_patch',ROOT/'patch-receiver.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    body=module.patch_receiver((ROOT/'base/commercial-reception-installed.mjs').read_bytes())
    if sha(body)!=AFTER_SHA:raise ValueError('RETRY_REPAIR_CANDIDATE_CHANGED')
    return body

def apply(api,Bundle,same_bundle,same_json,body):
    if sha(body)!=AFTER_SHA:raise ValueError('RETRY_REPAIR_CANDIDATE_CHANGED')
    settings=api.get_settings();before=api.get_bundle();old=indexed(before)[NAME].body
    if sha(old)==AFTER_SHA:
        if not same_json(settings,api.get_settings()) or not same_bundle(before,api.get_bundle()):raise ValueError('RUNTIME_CHANGED_BEFORE_PUT')
        return {'stage':'receiver_retries_already_repaired','sha256':AFTER_SHA,'writes':0,'settings_preserved':True,'other_modules_preserved':len(before.parts)-1}
    after=change(before,BEFORE_SHA,body,Bundle)
    if not same_json(settings,api.get_settings()) or not same_bundle(before,api.get_bundle()):raise ValueError('RUNTIME_CHANGED_BEFORE_PUT')
    attempted=False
    try:
        attempted=True;provider=api.put_bundle(after)
        current=api.get_bundle();observed_settings=api.get_settings()
        if not same_bundle(after,current) or not same_json(settings,observed_settings):raise ValueError('POST_RETRY_REPAIR_MISMATCH')
        return {'stage':'receiver_retries_repaired','before_sha256':BEFORE_SHA,'after_sha256':AFTER_SHA,'provider':provider,'writes':1,'modified_modules':[NAME],'other_modules_preserved':len(before.parts)-1,'settings_preserved':True,'MAX_TRIGGERS':8,'lease_ms':900000,'counter_reset':False,'trigger_changed':False}
    except Exception:
        if attempted:
            current=api.get_bundle()
            if not same_bundle(before,current):
                # Restore only our exact installed delta. Preserve concurrent
                # unrelated module changes and never replace unknown owned code.
                inverse=change(current,AFTER_SHA,old,Bundle)
                settings_now=api.get_settings();api.put_bundle(inverse)
                if not same_bundle(inverse,api.get_bundle()) or not same_json(settings_now,api.get_settings()):raise ValueError('RETRY_RECOVERY_NOT_VERIFIED') from None
        raise ValueError('RETRY_REPAIR_NOT_VERIFIED') from None

def main():
    guard(os.environ)
    body=reviewed_body()
    sys.path.insert(0,os.environ['CT593_ORIGINAL_TRANSPORT'])
    from scoped_content import CFClient,Bundle,same_bundle,same_json
    api=CFClient(os.environ['CLOUDFLARE_ACCOUNT_ID'],os.environ['CLOUDFLARE_API_TOKEN'])
    print(json.dumps(apply(api,Bundle,same_bundle,same_json,body)))

if __name__=='__main__':
    try:main()
    except Exception as e:
        allowed={'EXISTING_PILOT_BRANCH_REQUIRED','FREE_ONLY_REQUIRED','RETRY_REPAIR_AUTHORIZATION_REQUIRED','RETRY_REPAIR_NOT_REENTRANT','BUNDLE_LAYOUT_CHANGED','RETRY_RECEIVER_BASE_CHANGED','RETRY_REPAIR_CANDIDATE_CHANGED','RUNTIME_CHANGED_BEFORE_PUT','POST_RETRY_REPAIR_MISMATCH','RETRY_RECOVERY_NOT_VERIFIED','RETRY_REPAIR_NOT_VERIFIED'}
        print('::error::'+(str(e) if str(e) in allowed else 'RETRY_REPAIR_FAILED'));raise SystemExit(1)
