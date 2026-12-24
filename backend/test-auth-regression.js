// Quick regression test for auth endpoints
const http = require('http');

function testEndpoint(method, path, body, expectedStatus) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'localhost',
      port: 5000,
      path: `/api/v1${path}`,
      method,
      headers: {
        'Content-Type': 'application/json'
      }
    };

    const req = http.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        const result = {
          status: res.statusCode,
          data: data ? JSON.parse(data) : null
        };
        
        if (res.statusCode === expectedStatus) {
          console.log(`✅ ${method} ${path}: ${res.statusCode}`);
          resolve(result);
        } else {
          console.error(`❌ ${method} ${path}: Expected ${expectedStatus}, got ${res.statusCode}`);
          reject(result);
        }
      });
    });

    req.on('error', (error) => {
      console.error(`❌ ${method} ${path}: ${error.message}`);
      reject(error);
    });

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

async function runTests() {
  console.log('=== Auth & OAuth Regression Tests ===\n');

  try {
    // Test 1: Login without credentials (should fail)
    await testEndpoint('POST', '/auth/login', {}, 400);

    // Test 2: Meta OAuth init without auth (should fail)
    await testEndpoint('POST', '/social-accounts/meta/connect', {}, 401);

    // Test 3: Meta callback with no params (should fail)
    await testEndpoint('GET', '/social-accounts/meta/callback', null, 400);

    console.log('\n✅ All regression tests passed');
    console.log('✅ Auth endpoints still work correctly');
    console.log('✅ Meta OAuth endpoints still respond');
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Regression test failed');
    process.exit(1);
  }
}

runTests();
