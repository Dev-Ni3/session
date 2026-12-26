import { BadRequestException } from '@nestjs/common';

export type FieldErrors = Record<string, string>;

/** A 400 that names each invalid field. */
export class ValidationException extends BadRequestException {
  constructor(readonly fields: FieldErrors) {
    super('Check the highlighted fields');
  }
}
