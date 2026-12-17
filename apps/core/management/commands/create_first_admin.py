from django.core.management.base import BaseCommand, CommandError

from apps.core.accounts import AccountError, create_first_director


class Command(BaseCommand):
    help = "Creates the first Diretoria user and prints the temporary password once."

    def add_arguments(self, parser):
        parser.add_argument("--name", required=True)
        parser.add_argument("--username", required=True)

    def handle(self, *args, **options):
        try:
            member, password = create_first_director(options["name"], options["username"])
        except AccountError as error:
            raise CommandError(str(error)) from None
        self.stdout.write(f"Conta criada para {member.name} (usuário {member.user.username}).")
        self.stdout.write(f"Senha provisória: {password}")
        self.stdout.write("Ela aparece só agora. No primeiro acesso, crie a sua própria senha.")
