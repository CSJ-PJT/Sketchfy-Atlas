import { Check } from "lucide-react";
import { Avatar, characterOptions } from "./game/Avatar";

type AvatarPickerProps = {
  value: string;
  onChange: (seed: string) => void;
  label: string;
};

export function AvatarPicker({ value, onChange, label }: AvatarPickerProps) {
  return (
    <fieldset className="character-picker">
      <legend>{label}</legend>
      <div className="character-picker-grid">
        {characterOptions.map((character) => {
          const selected = character.id === value;
          return (
            <button
              className={`character-choice ${selected ? "selected" : ""}`}
              type="button"
              key={character.id}
              aria-pressed={selected}
              aria-label={`${label}: ${character.name}`}
              onClick={() => onChange(character.id)}
            >
              <Avatar seed={character.id} size={54} label={character.name.slice(0, 2)} />
              <span>{character.name}</span>
              {selected ? <Check size={15} aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
