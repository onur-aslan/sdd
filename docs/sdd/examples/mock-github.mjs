import http from 'node:http';

const port = Number(process.env.PORT || 43123);
const repo = 'onur-aslan/sdd';
const issueNumber = 9001;

const issue = {
  number: issueNumber,
  title: '`fix-bugs --dry-run` should show the issue URL',
  body: [
    'When `sdd fix-bugs --dry-run` prints the selected issues, it only shows the numeric id and title.',
    'The URL is already available in the normalized issue model, but it is not printed.',
    '',
    'Expected: each dry-run issue line includes the issue URL.',
    'Acceptance: keep the existing dry-run output stable and do not change the JSON result schema.'
  ].join('\n'),
  labels: [{ name: 'bug' }, { name: 'fix-bugs' }],
  html_url: `https://github.com/${repo}/issues/${issueNumber}`
};

const comments = [
  {
    user: { login: 'alice' },
    body: 'Reproduced with a local mock provider. The normalized issue object contains the URL.',
    created_at: '2026-01-01T10:00:00Z'
  },
  {
    user: { login: 'maintainer' },
    body: 'Keep the change limited to the dry-run rendering.',
    created_at: '2026-01-01T10:05:00Z'
  }
];

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://127.0.0.1:${port}`);
  response.setHeader('content-type', 'application/json');

  if (request.method === 'GET' && url.pathname === `/api/v3/repos/${repo}/issues`) {
    response.end(JSON.stringify([issue]));
    return;
  }

  if (request.method === 'GET' && url.pathname === `/api/v3/repos/${repo}/issues/${issueNumber}`) {
    response.end(JSON.stringify(issue));
    return;
  }

  if (request.method === 'GET' && url.pathname === `/api/v3/repos/${repo}/issues/${issueNumber}/comments`) {
    response.end(JSON.stringify(comments));
    return;
  }

  response.statusCode = 404;
  response.end(JSON.stringify({ message: `not found: ${request.method} ${url.pathname}` }));
});

server.listen(port, '127.0.0.1', () => {
  console.log(`mock GitHub listening on http://127.0.0.1:${port}`);
});
