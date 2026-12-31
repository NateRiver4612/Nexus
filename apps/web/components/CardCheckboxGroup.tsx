'use client';

import { Controller, useFormContext, type FieldPath, type FieldValues } from 'react-hook-form';
import { Pencil, type LucideIcon } from 'lucide-react';

import { Checkbox } from './ui/checkbox';
import { FormLabel } from './ui/form';
import { cn } from '@/lib/utils';

export type CardCheckboxOption = {
  value: string;
  label: string;
  icon?: LucideIcon;
  description?: string;
  onEdit?: () => void;
};

/** The field value kept in the form — value matches an option's value, label for display. */
export type CardCheckboxValue = {
  label: string;
  value: string;
};

type CardCheckboxGroupProps<TFieldValues extends FieldValues = FieldValues> = {
  /** Field name — must match a key registered in the parent FormProvider's schema */
  name: FieldPath<TFieldValues>;
  options: CardCheckboxOption[];
  label?: string;
  disabled?: boolean;
  className?: string;

  /** Fired after each change with the full next value — lets the parent sync to the server. */
  onValueChange?: (values: CardCheckboxValue[]) => void;
};

/**
 * Multi-select card grid bound to a `string[]` field, built on the shared `Checkbox` primitive.
 * The checkbox toggles selection; clicking the rest of the card opens its edit action when one exists.
 */
export const CardCheckboxGroup = <TFieldValues extends FieldValues = FieldValues>({
  name,
  options,
  label,
  disabled,
  className,
  onValueChange,
}: CardCheckboxGroupProps<TFieldValues>) => {
  const {
    control,
    formState: { errors },
  } = useFormContext<TFieldValues>();

  const fieldError = errors[name as string];

  return (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const values: CardCheckboxValue[] = (field.value ?? []) as CardCheckboxValue[];

        const isOptionSelected = (optionValue: string) =>
          values.some((v) => v.value === optionValue);

        const toggle = (option: CardCheckboxOption) => {
          const exists = isOptionSelected(option.value);
          const next = exists
            ? values.filter((v) => v.value !== option.value)
            : [...values, { label: option.label, value: option.value }];
          field.onChange(next);
          onValueChange?.(next);
        };

        return (
          <div className={cn('flex flex-col gap-3', className)}>
            {label && <FormLabel>{label}</FormLabel>}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {options.map((option) => {
                const isSelected = values.some((v) => v.value === option.value);
                const Icon = option.icon;

                return (
                  <div
                    key={option.value}
                    onClick={() => {
                      if (disabled) return;
                      if (option.onEdit) option.onEdit();
                      else toggle(option);
                    }}
                    className={cn(
                      'group flex min-h-[76px] cursor-pointer items-center gap-3 rounded-item border px-4 py-3 text-left transition-colors',
                      disabled && 'cursor-not-allowed opacity-50',
                      isSelected
                        ? 'border-action bg-primary-subtle'
                        : 'border-border bg-surface hover:border-placeholder',
                    )}
                  >
                    <span
                      onClick={(event) => event.stopPropagation()}
                      className="flex shrink-0 items-center"
                    >
                      <Checkbox
                        checked={isSelected}
                        value={option.value}
                        disabled={disabled}
                        onCheckedChange={() => toggle(option)}
                        aria-label={option.label}
                        className="size-5 rounded-md data-[state=checked]:border-action data-[state=checked]:bg-action data-[state=checked]:text-action-foreground"
                      />
                    </span>

                    <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {option.label}
                      </span>
                      {option.description && (
                        <span className="truncate text-xs text-muted-foreground">
                          {option.description}
                        </span>
                      )}
                    </span>

                    {option.onEdit && (
                      <span
                        role="button"
                        tabIndex={0}
                        aria-label={`Edit ${option.label}`}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          option.onEdit?.();
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== 'Enter' && event.key !== ' ') return;
                          event.preventDefault();
                          event.stopPropagation();
                          option.onEdit?.();
                        }}
                        className="shrink-0 cursor-pointer rounded-full p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
                      >
                        <Pencil size={14} />
                      </span>
                    )}

                    {Icon && (
                      <span
                        className={cn(
                          'flex size-9 shrink-0 items-center justify-center rounded-lg',
                          isSelected
                            ? 'bg-action text-action-foreground'
                            : 'bg-muted text-muted-foreground',
                        )}
                      >
                        <Icon size={18} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {fieldError && (
              <p className="text-destructive text-sm">{fieldError.message as string}</p>
            )}
          </div>
        );
      }}
    />
  );
};
