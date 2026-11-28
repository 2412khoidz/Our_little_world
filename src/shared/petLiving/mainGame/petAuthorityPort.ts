import type { PetActionCompletionEvent } from '../petBrainContract04B';
import type { PetFoodOfferIntent } from '../petBrainContract04B';
import type { PetMovementCompletionProposal } from '../petMovement/petMovementContract';

/** Advisory brain proposals. Persistent care and inventory stay with their domain APIs. */
export interface PetAuthorityPort {
  readonly mode: 'noop' | 'server';
  submitMovementProposal(proposal: PetMovementCompletionProposal): void;
  submitBrainCompletion(completion: PetActionCompletionEvent): void;
  submitFoodOfferIntent(intent: PetFoodOfferIntent): void;
}

export class DevNoOpPetAuthorityPort implements PetAuthorityPort {
  readonly mode = 'noop' as const;
  submitMovementProposal(_proposal: PetMovementCompletionProposal): void {}
  submitBrainCompletion(_completion: PetActionCompletionEvent): void {}
  submitFoodOfferIntent(_intent: PetFoodOfferIntent): void {}
}

export function createMainGamePetAuthorityPort(): PetAuthorityPort {
  return new DevNoOpPetAuthorityPort();
}