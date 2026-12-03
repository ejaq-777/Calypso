import assert from 'node:assert/strict';
import test from 'node:test';
import { imageSearchParams } from '../src/imageSearch.ts';
import { parseImageSearch, buildImageSearchFilter, imageSearchSort, InvalidImageSearch } from '../src/server/services/imageSearch.ts';

const warning = { $or: [{ 'metadata.Make': { $exists: true } }] };

test('default query and legacy warningsOnly compatibility', () => {
  assert.deepEqual(parseImageSearch({}), { search: '', privacy: 'all', size: 'all', sort: 'newest' });
  assert.equal(parseImageSearch({ warningsOnly: 'true' }).privacy, 'warnings');
  assert.equal(parseImageSearch({ warningsOnly: 'true', privacy: 'clear' }).privacy, 'clear');
  assert.deepEqual(buildImageSearchFilter(parseImageSearch({}), {}), {});
});

test('search uses literal, case-insensitive filename matching', () => {
  const options = parseImageSearch({ search: ' Vacation[1].jpg ' });
  assert.deepEqual(buildImageSearchFilter(options, {}), {
    $and: [{ originalName: { $regex: 'Vacation\\[1\\]\\.jpg', $options: 'i' } }],
  });
});

test('filename, existing warning predicate and size filter combine with AND', () => {
  const options = parseImageSearch({ search: 'vacation', privacy: 'warnings', size: 'medium' });
  assert.deepEqual(buildImageSearchFilter(options, warning), {
    $and: [{ originalName: { $regex: 'vacation', $options: 'i' } }, warning,
      { fileSize: { $gte: 1048576, $lt: 3145728 } }],
  });
});

test('clear filter is the complement of the existing warning predicate', () => {
  assert.deepEqual(buildImageSearchFilter(parseImageSearch({ privacy: 'clear' }), warning), { $and: [{ $nor: [warning] }] });
});

test('size bins have non-overlapping boundaries', () => {
  assert.deepEqual(buildImageSearchFilter(parseImageSearch({ size: 'small' }), {}), { $and: [{ fileSize: { $lt: 1048576 } }] });
  assert.deepEqual(buildImageSearchFilter(parseImageSearch({ size: 'large' }), {}), { $and: [{ fileSize: { $gte: 3145728 } }] });
});

test('invalid, repeated and oversized query inputs are rejected', () => {
  for (const query of [{ privacy: 'bad' }, { size: 'bad' }, { sort: 'bad' }, { search: ['a', 'b'] }, { search: 'x'.repeat(256) }]) {
    assert.throws(() => parseImageSearch(query), InvalidImageSearch);
  }
});

test('all five sorts include a stable unique tie breaker', () => {
  assert.deepEqual(imageSearchSort('newest'), { createdAt: -1, _id: -1 });
  assert.deepEqual(imageSearchSort('oldest'), { createdAt: 1, _id: 1 });
  assert.deepEqual(imageSearchSort('name'), { originalName: 1, _id: 1 });
  assert.deepEqual(imageSearchSort('largest'), { fileSize: -1, _id: -1 });
  assert.deepEqual(imageSearchSort('smallest'), { fileSize: 1, _id: 1 });
});

test('UI query encoding preserves literal special characters', () => {
  const options = parseImageSearch({ search: 'a&b+.jpg', privacy: 'clear', size: 'large', sort: 'name' });
  assert.deepEqual(parseImageSearch(Object.fromEntries(imageSearchParams(options))), options);
});
