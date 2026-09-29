// Quick test to check if backend is accessible
const http = require('http');

const options = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/v1/auth/login',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json'
  }
};

console.log('Testing backend at http://localhost:5000/api/v1/auth/login...');

const req = http.request(options, (res) => {
  console.log(`✓ Backend is responding!`);
  console.log(`Status: ${res.statusCode}`);
  console.log(`Headers:`, res.headers);
  
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    console.log('Response:', data);
  });
});

req.on('error', (error) => {
  console.error('✗ Backend is NOT accessible at port 5000');
  console.error('Error:', error.message);
  console.log('\nPlease make sure:');
  console.log('1. Backend server is running: cd backend && npm run dev');
  console.log('2. Backend .env has PORT=5000');
  console.log('3. MongoDB is connected');
});

// Send empty body to trigger 400 error (which proves server is responding)
req.write(JSON.stringify({}));
req.end();
