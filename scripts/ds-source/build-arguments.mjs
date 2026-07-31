export const parseBuildArguments = (args) => {
  let profileId;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--profile') {
      if (index + 1 >= args.length || args[index + 1].startsWith('--')) {
        throw new Error('--profile requer um id');
      }
      profileId = args[index + 1];
      index += 1;
      continue;
    }
    if (argument.startsWith('--profile=')) {
      profileId = argument.slice('--profile='.length);
      continue;
    }
    throw new Error(`Argumento desconhecido: ${argument}`);
  }
  if (profileId !== undefined && !profileId) {
    throw new Error('--profile requer um id');
  }
  return { profileId };
};
