@session
Feature: Signing in and out of the automations platform
  The accounts come from the build of the platform: "administrator" made it, "member" joined it by invitation.
  No scenario makes or removes an account.

  Scenario: The administrator signs in through the form and out again
    When I sign in to the automations platform through its form as "administrator"
    Then I should see "Personal Project"
    When I sign out of the automations platform
    Then I should be signed out of the automations platform

  Scenario: A wrong password is refused and opens no session
    When I try to sign in to the automations platform as "member" with a wrong password
    Then the sign-in form should refuse it with "Invalid email or password"

  Scenario: Signing up without an invitation is refused
    When I try to sign up to the automations platform as "visitor@example.org" with the password "dD.123123ddd"
    Then the sign-up form should refuse it with "Sign up is restricted. You need an invitation to join."

  Scenario: A password without a special character is refused before it is sent
    When I try to sign up to the automations platform as "visitor@example.org" with the password "plain1234"
    Then the sign-up form should refuse it with "Password must contain at least one special character"
    And the sign-up form should have sent nothing

  Scenario: A member signs in with the session the run keeps
    Given I am signed in to the automations platform as "member"
    Then I should see "Automations"
