import type { SessionConfigSelectGroup } from "@agentclientprotocol/sdk";
import { CaretDown } from "@phosphor-icons/react";
import type { SessionService } from "@hoggium/core/sessions/sessionService";
import { SESSION_SERVICE } from "@hoggium/core/sessions/sessionService";
import { useService } from "@hoggium/di/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  MenuLabel,
} from "@posthog/quill";
import type { Adapter } from "@posthog/shared";
import { gateRestrictedModelPick } from "@hoggium/ui/features/billing/modelGate";
import { ModelCostFooter } from "@hoggium/ui/features/sessions/components/ModelCostChip";
import { ModelRadioItem } from "@hoggium/ui/features/sessions/components/ModelRadioItem";
import { stripDisabledModelOption } from "@hoggium/ui/features/sessions/modelOptionFilters";
import { toPickerOption } from "@hoggium/ui/features/sessions/modelPickerOption";
import {
  flattenSelectOptions,
  useModelConfigOptionForTask,
  useSessionIsCloud,
  useSessionSelector,
} from "@hoggium/ui/features/sessions/sessionStore";
import { useModelRolloutFlags } from "@hoggium/ui/features/sessions/useModelRolloutFlags";
import { Fragment, useMemo } from "react";

interface ModelSelectorProps {
  taskId?: string;
  disabled?: boolean;
  onModelChange?: (modelId: string) => void;
  adapter?: Adapter;
}

export function ModelSelector({
  taskId,
  disabled,
  onModelChange,
}: ModelSelectorProps) {
  const sessionService = useService<SessionService>(SESSION_SERVICE);
  // Narrow reads instead of the whole session, so the model dropdown doesn't
  // re-render on every streamed token during a turn.
  const sessionStatus = useSessionSelector(taskId, (s) => s?.status);
  const sessionIsCloud = useSessionIsCloud(taskId);
  const rawModelOption = useModelConfigOptionForTask(taskId);
  const modelFlags = useModelRolloutFlags();
  const modelOption = rawModelOption
    ? stripDisabledModelOption(rawModelOption, modelFlags)
    : rawModelOption;

  const selectOption = modelOption?.type === "select" ? modelOption : undefined;
  const options = selectOption
    ? flattenSelectOptions(selectOption.options)
    : [];
  const groupedOptions = useMemo(() => {
    if (!selectOption || selectOption.options.length === 0) return [];
    if ("group" in selectOption.options[0]) {
      return selectOption.options as SessionConfigSelectGroup[];
    }
    return [];
  }, [selectOption]);

  if (!selectOption || options.length === 0) return null;

  const handleChange = (value: string) => {
    // A plan-restricted model opens the upgrade gate instead of becoming
    // the selection.
    if (gateRestrictedModelPick(options, value)) return;
    onModelChange?.(value);

    if (!taskId) return;
    if (sessionStatus !== "connected" && !sessionIsCloud) return;
    sessionService.setSessionConfigOption(taskId, selectOption.id, value);
  };

  const currentValue = selectOption.currentValue;
  const currentLabel =
    options.find((opt) => opt.value === currentValue)?.name ?? currentValue;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={disabled}
            aria-label="Model"
          >
            {currentLabel}
            <CaretDown
              size={10}
              weight="bold"
              className="text-muted-foreground"
            />
          </Button>
        }
      />
      <DropdownMenuContent
        align="start"
        side="top"
        sideOffset={6}
        className="min-w-[220px]"
      >
        {groupedOptions.length > 0 ? (
          <DropdownMenuRadioGroup
            value={currentValue}
            onValueChange={handleChange}
          >
            {groupedOptions.map((group, index) => (
              <Fragment key={group.group}>
                {index > 0 && <DropdownMenuSeparator />}
                <MenuLabel>{group.name}</MenuLabel>
                {group.options.map((model) => (
                  <ModelRadioItem
                    key={model.value}
                    model={toPickerOption(model)}
                  />
                ))}
              </Fragment>
            ))}
          </DropdownMenuRadioGroup>
        ) : (
          <DropdownMenuRadioGroup
            value={currentValue}
            onValueChange={handleChange}
          >
            {options.map((model) => (
              <ModelRadioItem key={model.value} model={toPickerOption(model)} />
            ))}
          </DropdownMenuRadioGroup>
        )}
        <ModelCostFooter />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
