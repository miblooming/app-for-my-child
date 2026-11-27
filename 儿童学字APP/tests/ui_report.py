from pathlib import Path
import json

def write_report(root,suite,checks,errors):
    build=root/'build';report={'passed':len(checks),'checks':checks,'runtimeErrors':errors}
    (build/(suite+'-ui-test-report.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
    reports=[json.loads(p.read_text(encoding='utf-8')) for p in [build/'characters-ui-test-report.json',build/'letters-ui-test-report.json'] if p.exists()]
    combined={'passed':sum(r['passed'] for r in reports),'checks':[c for r in reports for c in r['checks']],'runtimeErrors':[e for r in reports for e in r['runtimeErrors']]}
    (build/'ui-test-report.json').write_text(json.dumps(combined,ensure_ascii=False,indent=2),encoding='utf-8')
