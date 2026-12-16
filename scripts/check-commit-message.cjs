const fs = require('fs');

const PREFIXES = ['BD'];
const START_TEXTS = ['NOJIRA', 'DOCS'];
const MERGE = 'Merge';

const regex = new RegExp(
  `^(${PREFIXES.join('|')})-[1-9][0-9]*: |^${START_TEXTS.join(': |^')}: |^${MERGE}`,
);

const message = fs.readFileSync(process.argv[2], 'utf8');

if (!regex.test(message)) {
  console.error('\x1b[31mERROR: 👮 Commit message must start with one of:');
  console.error(
    `\x1b[31m  - Jira ticket, e.g. ${PREFIXES.map((p) => `${p}-123:`).join(', ')}`,
  );
  console.error(
    `\x1b[31m  - Allowed prefix: ${START_TEXTS.map((t) => `${t}:`).join(', ')}`,
  );
  console.error('\x1b[31m  - Merge commit (auto-generated)');
  console.error('\x1b[31mInstead the message was:');
  console.error('\x1b[37m' + message);
  console.error('\x1b[0m');
  process.exit(1);
}

console.log(
  '\x1b[32minfo: 🐵 the commit message correctly contains a Jira ticket ID or an allowed start text:',
);
console.log('\x1b[37m' + message + '\x1b[0m');
process.exit(0);
