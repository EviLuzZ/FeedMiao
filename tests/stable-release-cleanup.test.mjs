import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('stable cleanup deletes only prior published releases after verifying downloaded latest APK',()=>{
 const workflow=readFileSync('.github/workflows/build-apk.yml','utf8');
 const cleanup=workflow.slice(workflow.indexOf('cleanup-release-history:'));
 assert.match(cleanup,/needs\.build-apk\.result == 'success'/);
 const verify=cleanup.indexOf('sha256sum --check');
 const remove=cleanup.indexOf('gh api --method DELETE');
 assert.ok(verify>=0&&remove>verify);
 assert.match(cleanup,/\[\[ "\$latest" == "\$TAG" \]\]/);
 assert.match(cleanup,/\.draft\|not/);
 assert.match(cleanup,/\.tag_name != \$tag/);
 assert.match(cleanup,/\.created_at <= \$current/);
 assert.match(cleanup,/DELETE "repos\/\$GITHUB_REPOSITORY\/releases\/\$id"/);
 assert.doesNotMatch(cleanup,/\/actions\/runs\/|\/git\/refs\/|actions: write/);
 assert.match(workflow,/SHA-256 APK: \$\(sha256sum/);
});
