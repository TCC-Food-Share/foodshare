import { describe, expect, it } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';
import { IsInt, IsNotEmpty, IsOptional, IsString } from 'class-validator';

import { NoProhibitedContent } from '../content-moderation/no-prohibited-content.validator';
import { AppValidationPipe } from './app-validation.pipe';

class SampleDto {
  @IsString()
  @IsNotEmpty()
  @NoProhibitedContent()
  description!: string;

  @IsOptional()
  @IsString()
  @NoProhibitedContent()
  notes?: string;

  @IsOptional()
  @IsInt()
  quantity?: number;
}

describe('AppValidationPipe', () => {
  const pipe = new AppValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const run = (body: object) =>
    pipe.transform(body, { type: 'body', metatype: SampleDto }) as Promise<SampleDto>;
  const failure = async (body: object): Promise<BadRequestException> => {
    const error = await run(body).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    return error as BadRequestException;
  };

  it('accepts clean text and an absent optional field', async () => {
    await expect(run({ description: 'Alimento enviado' })).resolves.toMatchObject({
      description: 'Alimento enviado',
    });
  });

  it('rejects a link with the code and the field', async () => {
    const error = await failure({ description: 'Veja em www.exemplo.com' });
    expect(error.getResponse()).toEqual({
      code: 'PROHIBITED_CONTENT',
      message: 'Text contains prohibited content.',
      fields: ['description'],
    });
  });

  it('reports every rejected field', async () => {
    const error = await failure({ description: 'site.com.br', notes: 'contato@site.com' });
    expect(error.getResponse()).toMatchObject({
      code: 'PROHIBITED_CONTENT',
      fields: ['description', 'notes'],
    });
  });

  it('accepts words that used to be in the prohibited terms list', async () => {
    await expect(run({ description: 'Que merda' })).resolves.toBeDefined();
  });

  it('falls back to the default 400 when a format error comes along', async () => {
    const error = await failure({ description: 'site.com.br', quantity: 'muitos' });
    const response = error.getResponse() as { code?: string; message: string[] };
    expect(response.code).toBeUndefined();
    expect(response.message).toContain('quantity must be an integer number');
  });

  it('keeps the default 400 body for other validation errors', async () => {
    const error = await failure({ description: '' });
    expect(error.getResponse()).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['description should not be empty'],
    });
  });

  it('keeps rejecting unknown fields', async () => {
    const error = await failure({ description: 'ok', image: 'http://x' });
    expect(error.getResponse()).toMatchObject({ message: ['property image should not exist'] });
  });
});
