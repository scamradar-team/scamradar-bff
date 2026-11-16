import type { ApolloServerPlugin } from '@apollo/server';
import type { RequestContext } from '../security/identity';

export const errorPlugin: ApolloServerPlugin<RequestContext> = {
  async requestDidStart() {
    return {
      async didEncounterErrors({ errors, contextValue }) {
        for (const error of errors) error.extensions.correlationId = contextValue.correlationId;
      },
    };
  },
};
