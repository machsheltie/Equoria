const horseIdParameter = {
  in: 'path',
  name: 'horseId',
  required: true,
  schema: { type: 'integer', minimum: 1 },
  description: 'ID of a horse the signed-in player owns',
};

const traitEntry = {
  type: 'object',
  properties: {
    name: { type: 'string', description: 'Stored trait key; show definition.label to players' },
    definition: {
      type: 'object',
      nullable: true,
      properties: {
        label: { type: 'string' },
        type: { type: 'string', nullable: true },
        description: { type: 'string', nullable: true },
        category: { type: 'string' },
      },
    },
    isNew: {
      type: 'boolean',
      description: 'True until this viewer has seen the trait (glow once)',
    },
  },
};

export const traitSchemas = [
  {
    path: '/traits/horse/{horseId}',
    method: 'get',
    summary: "Get a horse's traits",
    description:
      'Requires sign-in and ownership of the horse. Unrevealed hidden traits are returned as a count only; ' +
      'the named `hidden` list is returned only to the game owner.',
    parameters: [horseIdParameter],
    responses: {
      200: {
        description: 'Horse traits retrieved',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                data: {
                  type: 'object',
                  properties: {
                    horseId: { type: 'integer' },
                    horseName: { type: 'string' },
                    bondScore: { type: 'integer' },
                    age: { type: 'integer' },
                    traits: {
                      type: 'object',
                      properties: {
                        positive: { type: 'array', items: traitEntry },
                        negative: { type: 'array', items: traitEntry },
                        dormant: { type: 'array', items: traitEntry },
                        hiddenCount: { type: 'integer' },
                        hidden: {
                          type: 'array',
                          items: traitEntry,
                          description: 'Present only for the game owner',
                        },
                      },
                    },
                    summary: {
                      type: 'object',
                      properties: {
                        totalTraits: { type: 'integer' },
                        visibleTraits: { type: 'integer' },
                        hiddenTraits: { type: 'integer' },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
      400: { description: 'Horse ID is not a positive integer' },
      401: { description: 'Not signed in' },
      404: { description: 'Horse not found' },
      500: { description: 'Failed to retrieve horse traits' },
    },
    tags: ['traits'],
  },
  {
    path: '/traits/horse/{horseId}/seen',
    method: 'post',
    summary: "Mark a horse's revealed traits as seen",
    description:
      "Requires sign-in and ownership of the horse. Writes only the viewer's private seen list, never a trait.",
    parameters: [horseIdParameter],
    responses: {
      200: {
        description: 'Traits marked as seen',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                data: { type: 'null' },
              },
            },
          },
        },
      },
      400: { description: 'Horse ID is not a positive integer' },
      401: { description: 'Not signed in' },
      404: { description: 'Horse or player not found' },
      500: { description: 'Failed to record seen traits' },
    },
    tags: ['traits'],
  },
];
