@team
Feature: The platform's users
  The administrator made the platform; the member joined it by invitation. Only the administrator sees Platform Admin.

  Scenario: The administrator sees both accounts with their roles
    Given I am signed in to the automations platform as "administrator"
    Then the platform's users should list "administrator@example.com" as "Admin"
    And the platform's users should list "member@example.com" as "Member"

  Scenario: Platform Admin is closed to a member
    Given I am signed in to the automations platform as "member"
    Then the platform admin should be closed to me
