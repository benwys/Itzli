const messages: Record<string, string> = {
  'view.diagram.error': 'Could not render diagram. {message}',
  'view.math.error': 'Invalid TeX. {message}',
  'view.fold.heading': 'Toggle heading fold',
  'view.fold.list': 'Toggle nested list',
  'view.task.toggle': 'Toggle task',
  'view.task.conflict': 'The file changed on disk. Reloading the document.',
  'view.task.readonly': 'The file is read-only.',
  'view.task.io': 'Could not save the task.',
  'view.link.disabled': 'Links between files are disabled',
  'view.link.missingAnchor': 'Heading or block not found.',
  'view.link.openError': 'Could not open the link.',
  'view.media.unsupported': 'Unsupported embed: {target}',
  'view.media.remote': 'Remote image blocked: {target}',
  'view.media.missing': '“{target}” — file not found',
  'view.code.copy': 'Copy',
  'view.code.copied': 'Copied',
  'view.code.copyError': 'Could not copy the code.',
  'view.properties.title': 'Properties',
  'view.properties.invalid': 'Invalid properties',
  'view.properties.empty': 'Empty',
};

export default messages;
