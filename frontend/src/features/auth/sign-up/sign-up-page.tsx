import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlertIcon, Loader2Icon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Form } from '@/components/ui/form';
import { AuthLayout } from '@/features/auth/auth-layout';
import type { ConfirmEmailState } from '@/features/auth/confirm-email/confirm-email-page';
import { homePathFor } from '@/features/auth/home-path';
import { FullPageSpinner } from '@/features/auth/protected-route';
import { AddressStep } from '@/features/auth/sign-up/address-step';
import { InstitutionalStep } from '@/features/auth/sign-up/institutional-step';
import { ProfilePhotoStep } from '@/features/auth/sign-up/profile-photo-step';
import { ProfileTypeStep } from '@/features/auth/sign-up/profile-type-step';
import { ResponsibleStep } from '@/features/auth/sign-up/responsible-step';
import {
  createBeneficiaryEntity,
  createEstablishment,
  toSignUpPayload,
} from '@/features/auth/sign-up/sign-up-api';
import {
  type SignUpInput,
  signUpSchema,
  STEP_FIELDS,
} from '@/features/auth/sign-up/sign-up-schema';
import { WizardProgress } from '@/features/auth/sign-up/wizard-progress';
import { useAuth } from '@/features/auth/use-auth';
import { imageErrorMessage } from '@/features/files/image-errors';
import { ApiError, isTooManyRequests } from '@/lib/api';
import { PROHIBITED_CONTENT_MESSAGE, prohibitedContentFields } from '@/lib/prohibited-content';

const LAST_STEP = 4;
const PHOTO_STEP = 4;

const FIELD_TO_STEP: Record<string, number> = {
  tradeName: 1,
  description: 1,
  cnpj: 1,
  institutionalEmail: 1,
  institutionalPhone: 1,
  personal: 2,
};

const FIELD_MESSAGES: Record<string, string> = {
  cnpj: 'Este CNPJ já está cadastrado.',
  institutionalEmail: 'Este e-mail institucional já está cadastrado.',
  institutionalPhone: 'Este celular institucional já está cadastrado.',
};

type ServerError =
  | { kind: 'dup-fields'; fields: string[] }
  | { kind: 'dup-race' }
  | { kind: 'invalid' }
  | { kind: 'rate-limited' }
  | { kind: 'network' };

function bannerText(error: ServerError): string {
  switch (error.kind) {
    case 'dup-fields':
      return 'Alguns dados informados já estão cadastrados. Revise os campos destacados.';
    case 'dup-race':
      return 'Não foi possível concluir: CNPJ, e-mail ou celular já cadastrados. Revise os dados e tente de novo.';
    case 'invalid':
      return 'Há dados inválidos no formulário. Revise e tente de novo.';
    case 'rate-limited':
      return 'Muitas tentativas de cadastro a partir desta rede. Aguarde uma hora e tente de novo.';
    case 'network':
      return 'Não foi possível concluir o cadastro. Tente novamente em instantes.';
  }
}

function extractDuplicateFields(body: unknown): string[] {
  if (body && typeof body === 'object' && 'fields' in body) {
    const fields = body.fields;
    if (Array.isArray(fields)) {
      return fields.filter((value): value is string => typeof value === 'string');
    }
  }
  return [];
}

function parseProfileType(value: string | null): SignUpInput['profileType'] | undefined {
  return value === 'establishment' || value === 'beneficiary' ? value : undefined;
}

export function SignUpPage() {
  const { status, role } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [serverError, setServerError] = useState<ServerError | null>(null);

  const form = useForm<SignUpInput>({
    resolver: zodResolver(signUpSchema),
    // Not 'onTouched': steps validate via form.trigger(), which sets an error
    // without marking the field touched, so onTouched's per-keystroke
    // revalidation never kicks in until an actual blur.
    mode: 'onChange',
    defaultValues: {
      profileType: parseProfileType(searchParams.get('profile')),
      companyName: '',
      tradeName: '',
      cnpj: '',
      institutionalEmail: '',
      institutionalPhone: '',
      description: '',
      name: '',
      email: '',
      personalPhone: '',
      password: '',
      passwordConfirmation: '',
      postalCode: '',
      street: '',
      number: '',
      complement: '',
      city: '',
      state: '',
    },
  });

  if (status === 'loading') return <FullPageSpinner />;
  if (status === 'authenticated') return <Navigate to={homePathFor(role)} replace />;

  const dupPersonal = serverError?.kind === 'dup-fields' && serverError.fields.includes('personal');
  const submitting = form.formState.isSubmitting;

  function goToStep(next: number) {
    setServerError(null);
    setStep(next);
  }

  async function goNext() {
    const ok = await form.trigger([...STEP_FIELDS[step]]);
    if (ok) goToStep(Math.min(step + 1, LAST_STEP));
  }

  function goBack() {
    goToStep(Math.max(step - 1, 0));
  }

  function handleSubmitError(error: unknown) {
    if (error instanceof ApiError && error.status === 409) {
      const fields = extractDuplicateFields(error.body);
      if (fields.length > 0) {
        for (const fieldName of fields) {
          if (fieldName in FIELD_MESSAGES) {
            form.setError(fieldName as keyof SignUpInput, { message: FIELD_MESSAGES[fieldName] });
          }
        }
        setServerError({ kind: 'dup-fields', fields });
        setStep(Math.min(...fields.map((fieldName) => FIELD_TO_STEP[fieldName] ?? LAST_STEP)));
        return;
      }
      setServerError({ kind: 'dup-race' });
      return;
    }
    const prohibitedFields = prohibitedContentFields(error);
    if (prohibitedFields.length > 0) {
      for (const fieldName of prohibitedFields) {
        form.setError(fieldName as keyof SignUpInput, { message: PROHIBITED_CONTENT_MESSAGE });
      }
      setStep(Math.min(...prohibitedFields.map((name) => FIELD_TO_STEP[name] ?? LAST_STEP)));
      return;
    }
    const imageMessage = imageErrorMessage(error);
    if (imageMessage) {
      form.setError('image', { message: imageMessage });
      setStep(PHOTO_STEP);
      return;
    }
    if (error instanceof ApiError && error.status === 400) {
      setServerError({ kind: 'invalid' });
      return;
    }
    if (isTooManyRequests(error)) {
      setServerError({ kind: 'rate-limited' });
      return;
    }
    setServerError({ kind: 'network' });
  }

  async function onSubmit(values: SignUpInput) {
    setServerError(null);
    const create =
      values.profileType === 'establishment' ? createEstablishment : createBeneficiaryEntity;
    try {
      await create(toSignUpPayload(values), values.image);
      // RF75: a conta nasce não confirmada; o código já foi enviado.
      const state: ConfirmEmailState = { email: values.email, from: 'sign-up' };
      void navigate('/confirmar-email', { replace: true, state });
    } catch (error) {
      handleSubmitError(error);
    }
  }

  return (
    <AuthLayout contentClassName="max-w-md">
      <WizardProgress step={step} />

      {serverError && (
        <Alert variant="destructive" className="mb-6">
          <CircleAlertIcon />
          <AlertDescription>{bannerText(serverError)}</AlertDescription>
        </Alert>
      )}

      <Form {...form}>
        {/* No type="submit" button: React reuses the same <button> node when a
            slot's type flips between "Continuar" and "Finalizar", so a click
            started on "Continuar" can land as a submit. */}
        <form onSubmit={(e) => e.preventDefault()} noValidate className="flex flex-col gap-6">
          {step === 0 && <ProfileTypeStep control={form.control} />}
          {step === 1 && <InstitutionalStep control={form.control} />}
          {step === 2 && <ResponsibleStep control={form.control} dupPersonal={dupPersonal} />}
          {step === 3 && <AddressStep />}
          {step === PHOTO_STEP && <ProfilePhotoStep control={form.control} />}

          <div className="flex gap-3">
            {step > 0 && (
              <Button type="button" variant="outline" className="flex-1" onClick={goBack}>
                Voltar
              </Button>
            )}
            {step < LAST_STEP ? (
              <Button type="button" className="flex-1" onClick={goNext}>
                Continuar
              </Button>
            ) : (
              <Button
                type="button"
                className="flex-1"
                disabled={submitting}
                onClick={() => void form.handleSubmit(onSubmit)()}
              >
                {submitting && <Loader2Icon className="animate-spin" />}
                {submitting ? 'Enviando…' : 'Finalizar cadastro'}
              </Button>
            )}
          </div>
        </form>
      </Form>
    </AuthLayout>
  );
}
