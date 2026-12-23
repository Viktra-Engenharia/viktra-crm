"""What each profile may do (system design §4.8). Nobody, and whoever is inactive, may do nothing."""


def _active(member):
    return member is not None and member.active


def can_collect(member):
    """Parcelas, payments and cobranças."""
    return bool(_active(member) and (member.is_cobranca or member.is_diretoria))


def can_see_costs(member):
    """Costs and cash flow."""
    return bool(_active(member) and member.is_diretoria)


def can_manage_team(member):
    """Accounts and team passwords."""
    return bool(_active(member) and (member.is_admin or member.is_diretoria))


def can_cancel_sale(member):
    return bool(_active(member) and (member.is_admin or member.is_diretoria))


def can_delete(member):
    """Delete for good a lead, a prospect or client, a quote or a site."""
    return bool(_active(member) and (member.is_admin or member.is_diretoria))


def can_define_goals(member):
    """Create, edit, copy and archive goals."""
    return bool(_active(member) and member.is_diretoria)
