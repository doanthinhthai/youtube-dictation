export function requireVocabularyBackup(data, owner) {
  const sections = ['cards', 'decks', 'memberships', 'schedules'];
  if (data?.format !== 'dicta-vocabulary' || data.version !== 1 || data.accountId !== owner
    || !sections.every(section => Array.isArray(data[section]))) {
    throw new Error('Bản sao từ vựng thiếu dữ liệu hoặc thuộc tài khoản khác.');
  }
  return data;
}
