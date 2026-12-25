import { createIconButton } from './jellyfin/action-sheet.ts';

/** Tells the user how to permit WebGPU on this plain HTTP address. A page cannot open the browser settings itself. */
export function createWebGpuHelp(settingUrl: string): HTMLElement {
  const steps = document.createElement('ol');
  steps.append(
    createStep('Copy this address and open it in a new tab.', settingUrl),
    createStep('Enter the address of this server.', location.origin),
    createStep('Select “Enabled” and restart the browser.'),
  );

  const help = document.createElement('div');
  help.className = 'anime4kHelp';
  help.append(
    createParagraph('Your browser permits WebGPU only on secure addresses. You can add this server as an exception.'),
    steps,
    createParagraph('Do this only for a server in a network that you trust. The connection stays without encryption.', 'secondary'),
  );
  return help;
}

function createParagraph(text: string, className = ''): HTMLElement {
  const paragraph = document.createElement('p');
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

function createStep(text: string, textToCopy?: string): HTMLElement {
  const step = document.createElement('li');
  step.append(text);
  if (textToCopy) step.append(createCopyField(textToCopy));
  return step;
}

function createCopyField(text: string): HTMLElement {
  const code = document.createElement('code');
  code.textContent = text;
  const button = createIconButton('content_copy', 'Copy', () => {
    const isCopied = copyText(code);
    button.title = isCopied ? 'Copied' : 'Select the text and copy it';
    button.firstElementChild!.className = `material-icons ${isCopied ? 'check' : 'content_copy'}`;
  });

  const field = document.createElement('div');
  field.className = 'anime4kCopyField';
  field.append(code, button);
  return field;
}

/** Copies the text of an element. The newer `navigator.clipboard` does not exist on plain HTTP addresses. */
function copyText(element: HTMLElement): boolean {
  getSelection()?.selectAllChildren(element);
  return document.execCommand('copy');
}
