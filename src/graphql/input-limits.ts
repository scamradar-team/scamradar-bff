import { Kind, type SelectionSetNode, type ValidationRule } from 'graphql';
import { PublicError } from '../security/errors';

export const inputLimits: ValidationRule = (context) => ({
  Document(node) {
    const operations = node.definitions.filter((definition) => definition.kind === Kind.OPERATION_DEFINITION);
    if (operations.length !== 1) context.reportError(new PublicError('BAD_USER_INPUT'));
  },
  OperationDefinition(node) {
    let fields = 0;
    function inspect(selectionSet: SelectionSetNode, depth: number, fragments: Set<string>): boolean {
      if (depth > 8) return false;
      for (const selection of selectionSet.selections) {
        if (selection.kind === Kind.FIELD) {
          fields += 1;
          if (fields > 200) return false;
          if (selection.selectionSet && !inspect(selection.selectionSet, depth + 1, fragments)) return false;
        } else if (selection.kind === Kind.INLINE_FRAGMENT) {
          if (!inspect(selection.selectionSet, depth, fragments)) return false;
        } else {
          const name = selection.name.value;
          if (fragments.has(name)) return false;
          const fragment = context.getFragment(name);
          if (fragment && !inspect(fragment.selectionSet, depth, new Set([...fragments, name]))) return false;
        }
      }
      return true;
    }
    if (!inspect(node.selectionSet, 1, new Set())) context.reportError(new PublicError('BAD_USER_INPUT'));
  },
});
