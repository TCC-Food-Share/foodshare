import {
  registerDecorator,
  type ValidationArguments,
  type ValidationOptions,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';

import { containsLink } from './prohibited-content';

export const NO_PROHIBITED_CONTENT = 'noProhibitedContent';

@ValidatorConstraint({ name: NO_PROHIBITED_CONTENT })
export class NoProhibitedContentConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value !== 'string' || !containsLink(value);
  }

  defaultMessage(args: ValidationArguments): string {
    return `${args.property} contains prohibited content`;
  }
}

export function NoProhibitedContent(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) => {
    registerDecorator({
      target: target.constructor,
      propertyName: String(propertyName),
      options,
      validator: NoProhibitedContentConstraint,
    });
  };
}
