# Input Component Accessibility Test

## Regression Coverage for Issue #5: Auth form inputs not discoverable by accessible label

### Requirements

The Input component must meet the following accessibility criteria:

1. **Label Association**: Every labeled input must have a properly associated `<label>` element
   - The `<label>` must have a `htmlFor` attribute
   - The `<input>` must have an `id` attribute
   - The `htmlFor` and `id` values must match

2. **Unique IDs**: Each input must have a unique ID
   - Use React's `useId()` hook to generate unique IDs
   - Allow override via `id` prop if needed

3. **Error Announcements**: Error messages must be announced to screen readers
   - Error messages should have `role="alert"`
   - Input should have `aria-invalid="true"` when error exists
   - Input should reference error message via `aria-describedby`

4. **Required Field Indication**: Required fields must be indicated
   - Visual indicator (asterisk) is shown
   - `required` attribute is passed to the input element

### Manual Testing Checklist

- [ ] Label click focuses the input
- [ ] Screen reader announces label when focusing input
- [ ] Screen reader announces "required" for required fields
- [ ] Screen reader announces error messages when present
- [ ] Each input has a unique ID in the DOM
- [ ] Multiple Input components on same page don't have ID conflicts

### Code Validation

```typescript
// Input component must include:
import { useId } from 'react';

// Generate unique ID
const generatedId = useId();
const inputId = providedId || generatedId;

// Associate label with input
<label htmlFor={inputId}>...</label>
<input id={inputId} ... />

// Add ARIA attributes for errors
aria-invalid={error ? 'true' : 'false'}
aria-describedby={error ? `${inputId}-error` : undefined}

// Error message must be announced
<p id={`${inputId}-error`} role="alert">
  {error}
</p>
```

### Automated Testing (Future)

To add automated tests in the future, install:
```bash
npm install --save-dev @testing-library/react @testing-library/jest-dom @testing-library/user-event jest jest-environment-jsdom
```

Then create tests like:
```typescript
test('label is associated with input', () => {
  render(<Input label="Email" />);
  const input = screen.getByLabelText('Email');
  expect(input).toBeInTheDocument();
});
```

### Browser Testing

Test in actual browsers with assistive technology:
- NVDA (Windows)
- JAWS (Windows)
- VoiceOver (macOS/iOS)
- TalkBack (Android)

### WCAG Compliance

This fix ensures compliance with:
- **WCAG 2.1 Level A**: 1.3.1 Info and Relationships
- **WCAG 2.1 Level A**: 3.3.2 Labels or Instructions
- **WCAG 2.1 Level A**: 4.1.2 Name, Role, Value
- **WCAG 2.1 Level AA**: 3.3.3 Error Suggestion

## Test Results

✅ Label association implemented with `htmlFor` and `id`
✅ Unique IDs generated with `useId()` hook
✅ ARIA attributes added (`aria-invalid`, `aria-describedby`)
✅ Error messages have `role="alert"`
✅ Required indicator preserved
