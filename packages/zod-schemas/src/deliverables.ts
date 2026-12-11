import { z } from '@hono/zod-openapi';

import { artifactStatusSchema, artifactTypes } from './artifacts';
import { projectCategoryEnum } from './categories';
import { idSchema, timestampSchema } from './common';

export const deliverableKinds = ['report', 'study_guide', 'diagram', 'code'] as const;

export const deliverableKindSchema = z.enum(deliverableKinds);

/** Which artifact type each deliverable kind is generated as (a 1:1 mapping today). */
export const DELIVERABLE_ARTIFACT_TYPE = {
  report: 'report',
  study_guide: 'study_guide',
  diagram: 'diagram',
  code: 'code',
} as const satisfies Record<(typeof deliverableKinds)[number], (typeof artifactTypes)[number]>;

export const deliverableSchema = z
  .object({
    id: idSchema,
    projectId: idSchema,
    category: projectCategoryEnum.openapi({ example: 'engineering' }),
    name: z.string().min(1).max(255).openapi({ example: 'Technical Design Doc' }),
    description: z.string().min(1).openapi({
      example: 'Architecture, constraints, alternatives, and key decisions',
    }),
    kind: deliverableKindSchema,
    /** The artifact generated from this deliverable; null until it has been generated. */
    artifactId: idSchema.nullable(),
    /** The linked artifact's status; null until it has been generated. */
    artifactStatus: artifactStatusSchema.nullable(),
    ...timestampSchema,
  })
  .openapi('Deliverable');

/** The validated output of the deliverable-suggestion AI task. */
export const deliverableSuggestionsSchema = z
  .object({
    deliverables: z
      .object({
        name: z.string().min(3).max(120),
        description: z.string().min(10).max(240),
        kind: deliverableKindSchema,
      })
      .array()
      .min(3)
      .max(8),
  })
  .openapi('DeliverableSuggestions');

export const deliverableListSchema = z.array(deliverableSchema).openapi('Deliverables');

/** Attach a set of deliverables (from the shared catalog) to a project. */
export const assignDeliverablesSchema = z.object({
  deliverableIds: z.array(idSchema).min(1),
});

export const deliverableParamsSchema = z.object({
  projectId: idSchema.openapi({
    param: { name: 'projectId', in: 'path' },
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  }),
  deliverableId: idSchema.openapi({
    param: { name: 'deliverableId', in: 'path' },
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  }),
});

/** Users may rename or re-describe a generated deliverable, not change its kind. */
export const updateDeliverableSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    description: z.string().min(1).max(500).optional(),
  })
  .refine((input) => input.name !== undefined || input.description !== undefined, {
    message: 'Provide a name or description to update.',
  });
