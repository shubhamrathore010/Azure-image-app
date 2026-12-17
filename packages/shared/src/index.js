export const healthPath = '/api/health';
export const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const maxImageBytes = 5 * 1024 * 1024;

export const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

export function safeName(name, extension) {
  if (typeof name !== 'string' || name.length > 255 ||
      /[\/\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)) return false;
  const suffix = name.toLowerCase().split('.').pop();
  return name.includes('.') && (suffix === extension || (extension === 'jpg' && suffix === 'jpeg'));
}

