"use client"

import { cn } from "@/lib/utils"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

const EMPTY_OPTION_VALUE = "__settro_empty_option__"

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

interface AppSelectProps {
  options: SelectOption[]
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
  placeholder?: string
  name?: string
  id?: string
  disabled?: boolean
  required?: boolean
  triggerClassName?: string
  contentClassName?: string
  "aria-label"?: string
}

function toInternalValue(value: string, hasEmptyOption: boolean) {
  if (value === "" && hasEmptyOption) {
    return EMPTY_OPTION_VALUE
  }

  return value
}

function fromInternalValue(value: string) {
  if (value === EMPTY_OPTION_VALUE) {
    return ""
  }

  return value
}

export function AppSelect({
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  name,
  id,
  disabled,
  required,
  triggerClassName,
  contentClassName,
  "aria-label": ariaLabel,
}: AppSelectProps) {
  const hasEmptyOption = options.some((option) => option.value === "")
  const normalizedValue =
    value === undefined ? undefined : toInternalValue(value, hasEmptyOption)
  const normalizedDefaultValue =
    defaultValue === undefined
      ? undefined
      : toInternalValue(defaultValue, hasEmptyOption)

  return (
    <Select
      name={name}
      disabled={disabled}
      required={required}
      onValueChange={(nextValue) => onValueChange?.(fromInternalValue(nextValue))}
      {...(normalizedValue !== undefined ? { value: normalizedValue } : {})}
      {...(normalizedDefaultValue !== undefined
        ? { defaultValue: normalizedDefaultValue }
        : {})}
    >
      <SelectTrigger
        id={id}
        aria-label={ariaLabel}
        className={cn("w-full", triggerClassName)}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className={contentClassName}>
        {options.map((option) => (
          <SelectItem
            key={`${option.value || EMPTY_OPTION_VALUE}:${option.label}`}
            value={toInternalValue(option.value, hasEmptyOption)}
            disabled={option.disabled}
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
