import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, MaxLength } from 'class-validator';

const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class TestEmailDto {
  @ApiProperty({
    example: 'ana@example.com',
    maxLength: 200,
    description: 'E-mail que recebe a mensagem. Não precisa estar cadastrado.',
  })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(200)
  email!: string;
}

export class TestEmailResponseDto {
  @ApiProperty({ example: 'ana@example.com', description: 'Destinatário.' })
  email!: string;

  @ApiProperty({ example: 'Confirme seu e-mail – Food Share', description: 'Assunto enviado.' })
  subject!: string;

  @ApiProperty({
    example: '482915',
    description: 'Código fictício e fixo do e-mail de teste. Não confirma nenhuma conta.',
  })
  code!: string;
}
