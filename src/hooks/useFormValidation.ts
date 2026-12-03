'use client';

import { useCallback, useRef, useState } from 'react';
import { extractFormErrors } from '@/lib/errors';

export type FieldErrorMap = Record<string, string>;

export interface ServerErrorMappingOptions {
  fieldAliases?: Record<string, string>;
  knownFields?: string[];
}

/**
 * Foca e rola suavemente até o primeiro campo inválido do formulário.
 * Respeita a ordem visual do DOM quando `form` está disponível.
 */
export function focusFirstInvalidField(
  form: HTMLFormElement | null,
  errors: FieldErrorMap,
  fallbackOrder?: string[]
): void {
  const invalidKeys = Object.keys(errors).filter((k) => Boolean(errors[k]));
  if (invalidKeys.length === 0) return;

  let targetEl: HTMLElement | null = null;

  if (form) {
    const invalidSet = new Set(invalidKeys);
    const controls = Array.from(
      form.querySelectorAll<HTMLElement>(
        '[data-field], input[name], select[name], textarea[name], button[data-field]'
      )
    );
    for (const el of controls) {
      const key = el.getAttribute('data-field') || el.getAttribute('name') || '';
      if (key && invalidSet.has(key) && !(el as HTMLInputElement).disabled) {
        targetEl = el;
        break;
      }
    }
  }

  if (!targetEl && form) {
    const ordered = fallbackOrder?.length
      ? fallbackOrder.filter((k) => Boolean(errors[k]))
      : invalidKeys;
    for (const key of ordered) {
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(key) : key;
      const found = form.querySelector<HTMLElement>(
        `[data-field="${escaped}"], [name="${escaped}"]`
      );
      if (found) {
        targetEl = found;
        break;
      }
    }
  }

  if (!targetEl && form) {
    targetEl = form.querySelector<HTMLElement>('[aria-invalid="true"]');
  }

  if (targetEl) {
    try {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch {
      // jsdom ou navegadores sem smooth scroll
    }
    try {
      targetEl.focus({ preventScroll: true });
    } catch {
      targetEl.focus();
    }
  }
}

/**
 * Hook compartilhado de validação e feedback visual de formulários.
 *
 * Regras de UX:
 * - Nunca exibe erros prematuramente na primeira digitação.
 * - Valida ao sair do campo (blur), ao tentar salvar (submit) e durante
 *   a correção de campos já sinalizados (ou tocados).
 * - Remove o erro imediatamente após correção válida.
 * - Preserva todos os dados preenchidos e mantém o formulário aberto em falhas.
 */
export function useFormValidation<TValues>(
  validateFn: (values: TValues) => FieldErrorMap,
  options?: {
    fieldOrder?: string[];
    fieldAliases?: Record<string, string>;
    knownFields?: string[];
  }
) {
  const formRef = useRef<HTMLFormElement | null>(null);
  const [errors, setErrors] = useState<FieldErrorMap>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const validateAndScheduleFocus = useCallback(
    (nextErrors: FieldErrorMap) => {
      const hasErrors = Object.keys(nextErrors).length > 0;
      if (hasErrors && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          focusFirstInvalidField(formRef.current, nextErrors, options?.fieldOrder);
        });
      }
    },
    [options?.fieldOrder]
  );

  const validateField = useCallback(
    (field: string, values: TValues) => {
      const all = validateFn(values);
      setErrors((prev) => {
        const nextMsg = all[field];
        if (!nextMsg) {
          if (!(field in prev)) return prev;
          const copy = { ...prev };
          delete copy[field];
          return copy;
        }
        if (prev[field] === nextMsg) return prev;
        return { ...prev, [field]: nextMsg };
      });
      return all[field] ?? null;
    },
    [validateFn]
  );

  /** Valida o campo ao sair (onBlur). */
  const handleFieldBlur = useCallback(
    (field: string, values: TValues) => {
      setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));
      return validateField(field, values);
    },
    [validateField]
  );

  /**
   * Revalida durante edição apenas se o campo já estiver sinalizado, tocado ou
   * após uma tentativa de envio. Também limpa erro geral quando o usuário ajusta dados.
   */
  const handleFieldChange = useCallback(
    (field: string, nextValues: TValues, relatedFields?: string[]) => {
      if (formError) setFormError(null);
      const targets = relatedFields ? [field, ...relatedFields] : [field];
      const shouldRevalidate = targets.some((f) => Boolean(errors[f]) || Boolean(touched[f]) || submitted);
      if (!shouldRevalidate) return;
      const all = validateFn(nextValues);
      setErrors((prev) => {
        let changed = false;
        const copy = { ...prev };
        for (const target of targets) {
          if (!prev[target] && !touched[target] && !submitted) continue;
          const nextMsg = all[target];
          if (!nextMsg) {
            if (target in copy) {
              delete copy[target];
              changed = true;
            }
          } else if (copy[target] !== nextMsg) {
            copy[target] = nextMsg;
            changed = true;
          }
        }
        return changed ? copy : prev;
      });
    },
    [errors, formError, submitted, touched, validateFn]
  );

  /** Valida todos os campos no submit e foca o primeiro campo inválido. */
  const validateAll = useCallback(
    (values: TValues): boolean => {
      setSubmitted(true);
      setFormError(null);
      const all = validateFn(values);
      const clean: FieldErrorMap = {};
      for (const [k, v] of Object.entries(all)) {
        if (v) clean[k] = v;
      }
      setErrors(clean);
      const ok = Object.keys(clean).length === 0;
      if (!ok) {
        validateAndScheduleFocus(clean);
      }
      return ok;
    },
    [validateAndScheduleFocus, validateFn]
  );

  /** Aplica erros estruturados ou de negócio retornados pelo servidor. */
  const applyServerError = useCallback(
    (error: unknown, override?: ServerErrorMappingOptions) => {
      const extracted = extractFormErrors(error, {
        fieldAliases: override?.fieldAliases ?? options?.fieldAliases,
        knownFields: override?.knownFields ?? options?.knownFields ?? options?.fieldOrder,
      });
      setSubmitted(true);
      setErrors(extracted.fieldErrors);
      setFormError(extracted.formError);
      validateAndScheduleFocus(extracted.fieldErrors);
      return extracted;
    },
    [options?.fieldAliases, options?.fieldOrder, options?.knownFields, validateAndScheduleFocus]
  );

  const setFieldError = useCallback((field: string, message: string | null) => {
    setErrors((prev) => {
      if (!message) {
        if (!(field in prev)) return prev;
        const copy = { ...prev };
        delete copy[field];
        return copy;
      }
      return { ...prev, [field]: message };
    });
  }, []);

  const resetValidation = useCallback(() => {
    setErrors({});
    setTouched({});
    setSubmitted(false);
    setFormError(null);
  }, []);

  const errorFor = useCallback((field: string): string | undefined => errors[field], [errors]);

  return {
    formRef,
    errors,
    touched,
    submitted,
    formError,
    setFormError,
    setErrors,
    setFieldError,
    errorFor,
    handleFieldBlur,
    handleFieldChange,
    validateField,
    validateAll,
    applyServerError,
    resetValidation,
  };
}
