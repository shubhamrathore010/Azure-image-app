import { connectStorage } from './storage.js';

try {
  const storage = await connectStorage();
  await storage.listImages({ limit: 1 });
  console.log('Private container accessible. Listing succeeded.');
} catch (error) {
  console.error('Storage check failed. Check backend configuration and container access.',
    error.statusCode ?? '', error.code ?? '');
  process.exitCode = 1;
}
