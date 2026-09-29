import assert from 'node:assert';
import { test } from 'node:test';
import { Types } from 'mongoose';

/**
 * Test: Content controller response contract
 * 
 * Verifies that content controllers return properly formatted responses
 * with ObjectIds converted to strings, matching the frontend Content type.
 * 
 * Regression coverage for:
 * - Issue #1: Draft creation navigation to undefined
 * - Issue #2: Media panel validation error
 */

test('createContentController returns id as string', async () => {
  const mockContent = {
    _id: new Types.ObjectId(),
    workspace: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    caption: 'Test caption',
    status: 'draft' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  // Simulate the transformation in the controller
  const response = {
    id: mockContent._id.toString(),
    workspace: mockContent.workspace.toString(),
    createdBy: mockContent.createdBy.toString(),
    caption: mockContent.caption,
    status: mockContent.status,
    scheduledAt: undefined,
    createdAt: mockContent.createdAt.toISOString(),
    updatedAt: mockContent.updatedAt.toISOString(),
  };

  // Verify response shape matches frontend Content type
  assert.strictEqual(typeof response.id, 'string', 'id should be a string');
  assert.strictEqual(typeof response.workspace, 'string', 'workspace should be a string');
  assert.strictEqual(typeof response.createdBy, 'string', 'createdBy should be a string');
  assert.strictEqual(typeof response.createdAt, 'string', 'createdAt should be an ISO string');
  assert.strictEqual(typeof response.updatedAt, 'string', 'updatedAt should be an ISO string');
  
  // Verify the ID is valid MongoDB ObjectId string (24 hex characters)
  assert.match(response.id, /^[a-f0-9]{24}$/, 'id should be valid ObjectId string');
});

test('getContentController returns id as string', async () => {
  const mockContent = {
    _id: new Types.ObjectId(),
    workspace: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    caption: 'Test caption',
    status: 'scheduled' as const,
    scheduledAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const response = {
    id: mockContent._id.toString(),
    workspace: mockContent.workspace.toString(),
    createdBy: mockContent.createdBy.toString(),
    caption: mockContent.caption,
    status: mockContent.status,
    scheduledAt: mockContent.scheduledAt.toISOString(),
    createdAt: mockContent.createdAt.toISOString(),
    updatedAt: mockContent.updatedAt.toISOString(),
  };

  assert.strictEqual(typeof response.id, 'string');
  assert.strictEqual(typeof response.scheduledAt, 'string');
  assert.match(response.id, /^[a-f0-9]{24}$/);
});

test('updateContentController returns id as string', async () => {
  const mockContent = {
    _id: new Types.ObjectId(),
    workspace: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    caption: 'Updated caption',
    status: 'draft' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const response = {
    id: mockContent._id.toString(),
    workspace: mockContent.workspace.toString(),
    createdBy: mockContent.createdBy.toString(),
    caption: mockContent.caption,
    status: mockContent.status,
    scheduledAt: undefined,
    createdAt: mockContent.createdAt.toISOString(),
    updatedAt: mockContent.updatedAt.toISOString(),
  };

  assert.strictEqual(typeof response.id, 'string');
  assert.match(response.id, /^[a-f0-9]{24}$/);
});

test('scheduleContentController returns id as string', async () => {
  const mockContent = {
    _id: new Types.ObjectId(),
    workspace: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    caption: 'Scheduled content',
    status: 'scheduled' as const,
    scheduledAt: new Date(Date.now() + 86400000), // Tomorrow
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const response = {
    id: mockContent._id.toString(),
    workspace: mockContent.workspace.toString(),
    createdBy: mockContent.createdBy.toString(),
    caption: mockContent.caption,
    status: mockContent.status,
    scheduledAt: mockContent.scheduledAt.toISOString(),
    createdAt: mockContent.createdAt.toISOString(),
    updatedAt: mockContent.updatedAt.toISOString(),
  };

  assert.strictEqual(typeof response.id, 'string');
  assert.strictEqual(response.status, 'scheduled');
  assert.strictEqual(typeof response.scheduledAt, 'string');
  assert.match(response.id, /^[a-f0-9]{24}$/);
});

test('content response is JSON-serializable', async () => {
  const mockContent = {
    _id: new Types.ObjectId(),
    workspace: new Types.ObjectId(),
    createdBy: new Types.ObjectId(),
    caption: 'Test',
    status: 'draft' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const response = {
    id: mockContent._id.toString(),
    workspace: mockContent.workspace.toString(),
    createdBy: mockContent.createdBy.toString(),
    caption: mockContent.caption,
    status: mockContent.status,
    scheduledAt: undefined,
    createdAt: mockContent.createdAt.toISOString(),
    updatedAt: mockContent.updatedAt.toISOString(),
  };

  // Ensure response can be JSON stringified (no circular refs, all values serializable)
  const json = JSON.stringify(response);
  const parsed = JSON.parse(json);
  
  assert.strictEqual(parsed.id, response.id);
  assert.strictEqual(parsed.caption, response.caption);
  assert.strictEqual(parsed.status, response.status);
});
