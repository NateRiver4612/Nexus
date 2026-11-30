import { z } from '@hono/zod-openapi';

export const projectCategoryValues = ['engineering', 'research', 'personal'] as const;

export const projectCategoryEnum = z.enum(projectCategoryValues);
